/*
 * The Commodore VIC-20 (`dev/plans/commodore/VIC20.md`, milestone M2). One translation unit: the shared NMOS 6502, the
 * VIC (`vic6561.c`), two VIAs (`via6522.c`), the memory (`vic20-memory.c`), the keyboard and the VIAs' pins
 * (`vic20-input.c`), the cassette port (`vic20-tape.c`), drive 8's shared block, the frame loop and the exports. Read `../README.md` first.
 *
 * Klive's own code, written from the research pack `dev/research/commodore/VIC20.md` (cited as VIC20 §n). Built by
 * `dev/scripts/build-vic20-wasm.cjs`.
 *
 * The time base (VIC20.md §3): one master tick is one CPU cycle, the VIC's phi1 half (a fetch, 4 dots) and then phi2:
 * the CPU's access, the VIAs' tick, the interrupt lines and the CPU's tick. Nothing ever stalls the CPU.
 */
#include "../../../../../m6502/wasm/m6502.h"

/* --- The CPU before `m6502.c`: the history hook names it */
static M6502 vic20Cpu;

/* --- The execution history (`m6502-history.c`): the machine's CPU only, at every opcode fetch */
#include "../../../../../m6502/wasm/m6502-history.h"
#define M6502_HISTORY_HOOK(c) \
  do { \
    if (m6502HistoryHeader.enabled && (c) == &vic20Cpu) m6502HistoryRecord((c), 0u); \
  } while (0)
/* --- The access profile (`z80-profile.c`, shared with the Z80 cores): its header before the core */
#define Z80_ALWAYS_INLINE static inline __attribute__((always_inline))
#include "../../../../../z80/wasm/z80-profile.h"

#include "../../../../../m6502/wasm/m6502.c"
#include "../../../common/wasm/via6522.c"
#include "../../../common/wasm/iec.c"
#include "../../../common/wasm/gcr-disk.c"

/* --- Drive 8 and the debugger's two CPUs, shared by the Commodore cores (`drive8-host.h`) */
#define CBM_CORE_PREFIX vic20
#include "../../../common/wasm/drive8-host.h"

static Via6522 vic20Via1;
static Via6522 vic20Via2;
static const Drive1541 *vic20BusDrive(void) { return vic20Drive8Attached ? &vic20Drive8 : 0; }

#include "vic6561.c"
static Vic6561 vic20Vic;
static uint8_t vic20Pixels[VIC6561_MAX_CYCLES * VIC6561_DOTS * VIC6561_MAX_LINES];

#include "vic20-memory.c"
#include "vic20-tape.c"
#include "vic20-input.c"
uint32_t vic20GetCpuHz(void);
#include "vic20-audio.c"

uint32_t vic20Peek(uint32_t address);

static uint8_t vic20FrameCompleted;
/* The CPU never waits at an opcode fetch here: `drive8-debug.c` asks */
#define vic20SyncHeld 0u

/*
 * The VICE testbench's "debug cartridge" (`testbench/readme.txt` in VICE's testprogs): on the VIC-20 a test writes its
 * result to $910F, $00 pass and $FF fail. Off unless a harness switches it on; then a write there ends
 * `vic20RunUntilExit` and is kept as 0x100 | value.
 */
static uint8_t vic20DebugCart;
static uint32_t vic20DebugExit;

/* ------------------------------------------------------------------------------------------------
 * The CPU's bus
 * ---------------------------------------------------------------------------------------------- */

/*
 * $9000-$93FF (VIC20 §4.3): A8 = A9 = 0 selects the VIC, A4 VIA1 and A5 VIA2, each without regard to the others. So
 * several chips can answer one address: a read gives their bytes ANDed, a write reaches them all (VICE's `via_wrap` and
 * `via_mapping` programs set both VIAs up through $913x). Nothing selected, as at $9100 and $9200: the open bus. The VIAs'
 * mirrors and $9100/$9200 are proven by those programs and by real machines' dumps; that $9010-$903F reach the VIC too, by
 * xvic alone.
 */
#define VIC20_SELECTS_VIC(address) (((address) & 0x0300u) == 0u)
#define VIC20_SELECTS_VIA1(address) (((address) & 0x0010u) != 0u)
#define VIC20_SELECTS_VIA2(address) (((address) & 0x0020u) != 0u)

/*
 * The two data buses (VIC20 §2.2). The VIC and the CPU take turns on the bus of the internal memory; the CPU's own goes on
 * to the ROMs and the expansion port, and the two are joined only while the CPU uses the internal one. So an address
 * nothing answers reads the byte that was last on the bus it hangs on: the VIC's at $0400-$0FFF, in $9000-$93FF and in
 * colour RAM's upper nibble, else the CPU's own last byte, as `VIC20/unconnected` shows.
 */
static uint8_t vic20CpuBus;
#define VIC20_OPEN_ON_VIC_BUS(address) ((address) < 0x1000u)
#define VIC20_ON_VIC_BUS(address) ((address) < 0x2000u || ((address) >= 0x8000u && (address) < 0x9800u))

static uint8_t vic20IoRead(uint16_t address) {
  uint8_t value = 0xFF;
  uint8_t selected = 0;
  if (VIC20_SELECTS_VIC(address)) {
    value = vic6561Read(&vic20Vic, (uint8_t)address);
    if ((address & 0x0Eu) == 0x8u) vic20PotReads++;
    selected = 1;
  }
  if (VIC20_SELECTS_VIA1(address)) {
    /* --- Port A reads the serial bus: the drive catches up first */
    const uint8_t reg = (uint8_t)(address & 0x0Fu);
    if (reg == 0x1 || reg == 0xF) {
      vic20DriveSync();
      vic20UpdateVia1Pins();
    }
    value &= via6522Read(&vic20Via1, reg);
    selected = 1;
  }
  if (VIC20_SELECTS_VIA2(address)) {
    vic20UpdateVia2Pins();
    value &= via6522Read(&vic20Via2, (uint8_t)address);
    selected = 1;
  }
  return selected ? value : vic20Vic.bus;
}

static void vic20IoWrite(uint16_t address, uint8_t value) {
  if (vic20DebugCart && address == 0x910Fu) vic20DebugExit = 0x100u | value;
  if (VIC20_SELECTS_VIC(address)) vic6561Write(&vic20Vic, (uint8_t)address, value);
  const uint8_t via1 = VIC20_SELECTS_VIA1(address);
  const uint8_t via2 = VIC20_SELECTS_VIA2(address);
  if (!via1 && !via2) return;
  /* --- Either VIA can drive the serial bus: the drive runs its owed cycles with the old lines first */
  vic20DriveSync();
  if (via1) {
    via6522Write(&vic20Via1, (uint8_t)address, value);
    vic20UpdatePen();
  }
  if (via2) via6522Write(&vic20Via2, (uint8_t)address, value);
  vic20IecFromVias();
}

static inline uint8_t vic20CpuRead(uint16_t address) {
  switch (vic20Map[address >> 10]) {
    case VIC20_MAP_RAM: return vic20Ram[address];
    case VIC20_MAP_KERNAL: return vic20Kernal[address & 0x1FFFu];
    case VIC20_MAP_BASIC: return vic20Basic[address & 0x1FFFu];
    case VIC20_MAP_CART: return vic20CartRead(address);
    case VIC20_MAP_CHAR: return vic20Chargen[address & 0x0FFFu];
    case VIC20_MAP_IO: return vic20IoRead(address);
    /* Colour RAM has four bits; the bus keeps the VIC's last byte in the others (VIC20 §3.2) */
    case VIC20_MAP_COLOR: return (uint8_t)(vic20ColorRam[address & 0x3FFu] | (vic20Vic.bus & 0xF0u));
    default: return VIC20_OPEN_ON_VIC_BUS(address) ? vic20Vic.bus : vic20CpuBus;
  }
}

static inline void vic20CpuWrite(uint16_t address, uint8_t value) {
  switch (vic20Map[address >> 10]) {
    case VIC20_MAP_RAM: vic20Ram[address] = value; break;
    case VIC20_MAP_IO: vic20IoWrite(address, value); break;
    case VIC20_MAP_COLOR: vic20ColorRam[address & 0x3FFu] = (uint8_t)(value & 0x0Fu); break;
    default: break;
  }
}

void vic20SetCapture(uint32_t on) { vic20Capture = (uint8_t)(on != 0); }

static inline void vic20Serve(M6502 *c) {
  if (c->rw) c->data = vic20CpuRead(c->addr);
  else vic20CpuWrite(c->addr, c->data);
  vic20CpuBus = c->data;
  if (VIC20_ON_VIC_BUS(c->addr)) vic20Vic.bus = c->data;
  if (vic20Capture && !c->dummy && !c->code) m6502AccessLogRecord(&vic20AccessLog, c->addr, c->data, !c->rw);
}

/* An interrupt acknowledge in progress, for the profile: 0 none, 1 IRQ, 2 NMI */
static uint8_t vic20ProfileAck;

/*
 * The access profile's view of the CPU in one cycle, as the C64's (`c64ProfileBefore`, `c64ProfileAfter`): `before`
 * runs before the CPU's access is served, `after` after its tick. Out of line: the cycle pays a load and a branch
 * while the profile is off
 */
static __attribute__((noinline)) void vic20ProfileBefore(const M6502 *c) {
  if (c->code && !c->sync) Z80_PROFILE_FETCH(c->addr, 0u);
  else if (!c->dummy && !c->code) {
    if (c->rw) Z80_PROFILE_READ(c->addr);
    else Z80_PROFILE_WRITE(c->addr);
  }
}

static __attribute__((noinline)) void vic20ProfileAfter(const M6502 *c, uint8_t wasSync) {
  if (wasSync && !c->halted) {
    if (c->brkFlags & (M6502_BRK_IRQ | M6502_BRK_NMI)) {
      /* The sequence that replaced the opcode is an acknowledge, charged to no address */
      vic20ProfileAck = (c->brkFlags & M6502_BRK_NMI) ? 2u : 1u;
      Z80_PROFILE_MARK();
      Z80_PROFILE_INT(vic20ProfileAck == 2u);
    } else if (!(c->brkFlags & M6502_BRK_RESET)) {
      Z80_PROFILE_FETCH(c->opStart, 1u);
      switch (c->data) {
        case 0x20: Z80_PROFILE_CALL(0u); break; /* JSR */
        case 0x00: Z80_PROFILE_CALL(1u); break; /* BRK: a call through a vector, as RST */
        case 0x60: /* RTS */
        case 0x40: Z80_PROFILE_RET(); break; /* RTI */
        default: break;
      }
    }
  }
  if (c->sync) {
    if (vic20ProfileAck) {
      Z80_PROFILE_ACK_END(vic20ProfileAck == 2u);
      vic20ProfileAck = 0u;
    } else {
      Z80_PROFILE_END();
    }
  }
}

/* Before a run returns to the host: whatever reads the machine sees every chip at the same cycle */
static inline void vic20RunSync(void) { vic20DriveSync(); }

/*
 * One master tick. `driveLazy` (`vic20DriveLazy`) and `profiling` are host settings that hold through a run, so the
 * plain frame loop passes them as constants (`vic20CycleUnwatched`), as the C64's does
 */
static inline __attribute__((always_inline)) void vic20CycleWith(const uint8_t driveLazy, const uint8_t profiling) {
  M6502 *c = &vic20Cpu;
  /* --- Drive cycles a debugger stop left come first: they belong before this cycle */
  if (vic20Drive8Attached && !driveLazy && drive1541Owes(&vic20Drive8) && drive1541Drain(&vic20Drive8, &vic20Iec)) return;
  const uint8_t wasSync = c->sync;
  vic6561Phi1(&vic20Vic);
  if (vic20Vic.frameCompleted) {
    vic20FrameCompleted = 1;
    vic20AudioFrameCompleted();
  }
  vic20SoundTick();
  vic20PotTick();
  vic20AudioCycle();
  if (profiling) vic20ProfileBefore(c);
  vic20Serve(c);
  if (vic20Tape.mode != CBM_TAPE_EMPTY) vic20TapeCycle();
  via6522Tick(&vic20Via1);
  via6522Tick(&vic20Via2);
  c->nmi = vic20Via1.irq;
  c->irq = vic20Via2.irq;
  m6502Tick(c);
  if (profiling) vic20ProfileAfter(c, wasSync);
  /* --- Drive 8 runs the cycles this one yields, after it; a lazy one owes them */
  if (vic20Drive8Attached) {
    if (driveLazy) vic20Drive8.accumulator += vic20Drive8.perHostCycle;
    else drive1541Tick(&vic20Drive8, &vic20Iec);
  }
}

static inline void vic20Cycle(void) { vic20CycleWith(vic20DriveLazy(), z80ProfileHeader.enabled); }

/* Whether a plain run may take `vic20CycleUnwatched`: nothing watches the drive or the CPU's accesses */
static inline uint8_t vic20Unwatched(void) { return (uint8_t)(vic20DriveLazy() && !z80ProfileHeader.enabled); }

/* Cycles until the VIC starts a frame */
static void vic20RunFrame(void) {
  if (vic20Unwatched()) {
    do {
      vic20CycleWith(1u, 0u);
    } while (!vic20FrameCompleted);
  } else {
    do {
      vic20Cycle();
    } while (!vic20FrameCompleted);
  }
}

/* ------------------------------------------------------------------------------------------------
 * The machine's exports
 * ---------------------------------------------------------------------------------------------- */

uint8_t *vic20RamPtr(void) { return vic20Ram; }
uint8_t *vic20BasicPtr(void) { return vic20Basic; }
uint8_t *vic20KernalPtr(void) { return vic20Kernal; }
uint8_t *vic20ChargenPtr(void) { return vic20Chargen; }
uint8_t *vic20ColorRamPtr(void) { return vic20ColorRam; }
uint8_t *vic20PixelsPtr(void) { return vic20Pixels; }
#include "../../../common/wasm/drive8-exports.c"

/* The frame buffer's size: every cycle's 4 dots of every line (the host crops the TV window) */
uint32_t vic20GetScreenWidth(void) { return (uint32_t)vic20Vic.cyclesPerLine * VIC6561_DOTS; }
uint32_t vic20GetScreenHeight(void) { return vic20Vic.chip == VIC6561_NTSC ? 261u : 312u; }
/* The field in progress, in cycles: 261 lines on NTSC, and with interlace 262.5, the odd half cycle in every other field */
uint32_t vic20GetFrameCycles(void) {
  if (vic20Vic.chip == VIC6561_NTSC && (vic20Vic.reg[0] & 0x80u)) return vic20Vic.halfField ? 17062u : 17063u;
  return (uint32_t)vic20Vic.cyclesPerLine * vic20GetScreenHeight();
}
uint32_t vic20GetFrameCompleted(void) { return vic20FrameCompleted; }
uint32_t vic20GetFrames(void) { return vic20Vic.frames; }
/* The beam: the line, and the cycle run last, both from 0 */
uint32_t vic20GetRasterLine(void) { return vic20Vic.line; }
uint32_t vic20GetRasterCycle(void) { return vic6561LineCycle(&vic20Vic); }
/* A VIC register as written; `vic20Peek` has it as the CPU reads it */
uint32_t vic20GetVicRegister(uint32_t reg) { return vic20Vic.reg[reg & 15u]; }
/* The panels' getters: a field of the VIC, and of VIA1 (0) or VIA2 (1) with its pins as a read now would see them */
uint32_t vic20GetVicField(uint32_t field) { return vic6561GetField(&vic20Vic, field); }
uint32_t vic20GetMachineViaField(uint32_t n, uint32_t field) {
  Via6522 *v = n ? &vic20Via2 : &vic20Via1;
  const Via6522 before = *v;
  if (n) vic20UpdateVia2Pins();
  else vic20UpdateVia1Pins();
  const uint32_t value = via6522GetField(v, field);
  *v = before;
  return value;
}
uint32_t vic20GetRamBlocks(void) { return vic20RamBlocks; }
/* What a 1K page reads: VIC20_MAP_* */
uint32_t vic20GetMap(uint32_t page) { return vic20Map[page & 63u]; }
/* The CPU's clock, rounded (VIC20 §1.3): 14.318181 MHz / 14, 4.43361875 MHz / 4 */
uint32_t vic20GetCpuHz(void) { return vic20Vic.chip == VIC6561_NTSC ? 1022727u : 1108405u; }

/* The cartridge: its ROM goes to `vic20CartRomPtr()` (BLK1, 2, 3 and 5, 8K each), then the blocks it holds go in. The host powers
   the machine on around a change: the KERNAL looks for an autostart cartridge at $A000 when it starts */
uint8_t *vic20CartRomPtr(void) { return vic20CartRom; }
void vic20CartInsert(uint32_t blocks) {
  vic20CartBlocks = (uint8_t)(blocks & VIC20_CART_BLOCKS);
  vic20BuildMap();
}
uint32_t vic20GetCartBlocks(void) { return vic20CartBlocks; }

/* Power on with the VIC `chip` (VIC6561_*) and the RAM expansion `ramBlocks` (VIC20_RAM_*). The ROMs stay as uploaded, a cartridge and a tape in place */
void vic20Init(uint32_t chip, uint32_t ramBlocks) {
  vic20RamBlocks = (uint8_t)(ramBlocks & VIC20_RAM_ALL);
  vic20BuildMap();
  vic20InitRam();
  m6502Init(&vic20Cpu, M6502_NMOS);
  via6522PowerOn(&vic20Via1);
  via6522PowerOn(&vic20Via2);
  vic20TapeReset();
  vic6561Reset(&vic20Vic, chip == VIC6561_NTSC ? VIC6561_NTSC : VIC6561_PAL, vic20Pixels);
  vic20AudioReset();
  vic20ClearKeys();
  vic20UnplugPort();
  vic20CpuBus = 0xFF;
  vic20FrameCompleted = 0;
  m6502Reset(&vic20Cpu);
  /* --- The serial bus and drive 8, on the host's crystal: PAL 4.43361875 MHz / 4 = 17.734475 MHz / 16, NTSC
     14.318181 MHz / 14 */
  iecReset(&vic20Iec);
  vic20IecFromVias();
  const uint8_t ntsc = vic20Vic.chip == VIC6561_NTSC;
  drive1541PowerOn(&vic20Drive8, vic20DriveRom, &vic20Disk8, 8, ntsc ? 14318181u : 17734475u, ntsc ? 14u : 16u);
  m6502Reset(&vic20Drive8.cpu);
}

/* The RESET line: the CPU and the VIAs restart; RAM keeps its contents. The VIC has no reset pin: it runs on */
void vic20Reset(void) {
  vic20RunSync();
  via6522Reset(&vic20Via1);
  via6522Reset(&vic20Via2);
  vic20UpdatePen();
  m6502Reset(&vic20Cpu);
  /* --- The serial bus carries RESET: the drives restart too */
  vic20IecFromVias();
  drive1541Reset(&vic20Drive8);
}

/* Runs until the VIC starts the next frame (line 0, cycle 0) */
void vic20ExecuteFrame(void) {
  vic20DriveWatch = 0u;
  vic20AudioTakeFrame();
  vic20FrameCompleted = 0;
  vic20RunFrame();
  vic20RunSync();
}

/* The debug cartridge (test harnesses only) */
void vic20SetDebugCart(uint32_t on) {
  vic20DebugCart = (uint8_t)(on != 0);
  vic20DebugExit = 0;
}
uint32_t vic20GetDebugExit(void) { return vic20DebugExit; }

/* Runs until a debug-cartridge write or `maxCycles` ticks; returns the ticks run */
uint32_t vic20RunUntilExit(uint32_t maxCycles) {
  vic20DriveWatch = 0u;
  vic20AudioTakeFrame();
  uint32_t i = 0;
  while (i < maxCycles && !vic20DebugExit) {
    vic20Cycle();
    i++;
  }
  vic20RunSync();
  return i;
}

/* Runs `cycles` master ticks */
void vic20Run(uint32_t cycles) {
  vic20DriveWatch = 0u;
  vic20AudioTakeFrame();
  for (uint32_t i = 0; i < cycles; i++) vic20Cycle();
  vic20RunSync();
}

/* --- The debugger's step of either CPU, `vic20ExecuteInstruction` among it */
#include "../../../common/wasm/drive8-debug.c"

/* Finishes the instruction a plain frame stopped in; nothing at an instruction boundary (as `c64FinishInstruction`) */
void vic20FinishInstruction(void) {
  vic20DriveWatch = 0u;
  while (!vic20Cpu.sync && !vic20Cpu.jammed) vic20Cycle();
  vic20RunSync();
}

/* The host's frame (as `c64ExecuteHostFrame`): a frame and the rest of the instruction it ended in; an armed replay
   target stops it at the first instruction boundary at or past the target */
static void vic20HostFrame(void) {
  vic20DriveWatch = 0u;
  vic20AudioTakeFrame();
  vic20FrameCompleted = 0;
  if (m6502HistoryHeader.stopState != 0u) {
    if (m6502HistoryStopNow() != 0u) return;
    do {
      vic20Cycle();
      if (vic20Cpu.sync && m6502HistoryStopNow() != 0u) return;
    } while (!vic20FrameCompleted);
  } else {
    vic20RunFrame();
  }
  while (!vic20Cpu.sync && !vic20Cpu.jammed) vic20Cycle();
}
void vic20ExecuteHostFrame(void) {
  vic20HostFrame();
  vic20RunSync();
}

/* The CPU's view of a byte, without side effects: a VIA answers from a copy, so no flag clears */
uint32_t vic20Peek(uint32_t address) {
  address &= 0xFFFFu;
  if (vic20Map[address >> 10] != VIC20_MAP_IO) return vic20CpuRead((uint16_t)address);
  const Via6522 via1 = vic20Via1, via2 = vic20Via2;
  const uint32_t potReads = vic20PotReads;
  const uint8_t value = vic20IoRead((uint16_t)address);
  vic20Via1 = via1;
  vic20Via2 = via2;
  vic20PotReads = potReads;
  return value;
}

/* ------------------------------------------------------------------------------------------------
 * The debugger's side: the 6502's exports (every one takes the CPU's index first: 0 the machine's, 1 drive 8's), the
 * shared in-core debug loop and condition evaluator, the execution history and the access profile. The
 * README's "The debugger and state files" names their proofs
 * ---------------------------------------------------------------------------------------------- */

#define M6502_EXPORT_PREFIX vic20
#include "../../../../../m6502/wasm/m6502-cpu-exports.c"

#define Z80_DEBUG_LOOP_PREFIX vic20
#include "../../../../../z80/wasm/z80-debug-loop.c"

#include "../../../../../m6502/wasm/m6502-condition.h"
#include "../../../../../z80/wasm/z80-condition.c"

/* --- A record's context: the RAM blocks fitted and the cartridge's. The map is fixed while the machine runs */
static inline void vic20HistoryContext(uint8_t *out16) {
  for (uint32_t i = 0; i < 16u; i++) out16[i] = 0;
  out16[0] = vic20RamBlocks;
  out16[1] = vic20CartBlocks;
}
#define M6502_HISTORY_CAPACITY 65536u
#define M6502_HISTORY_PEEK(address) ((uint8_t)vic20Peek(address))
#define M6502_HISTORY_FRAME() (vic20Vic.frames)
#define M6502_HISTORY_FRAME_TACT() ((uint32_t)vic20Vic.line * vic20Vic.cyclesPerLine + vic6561LineCycle(&vic20Vic))
#define M6502_HISTORY_PHASE() ((vic20Cpu.sync || vic20Cpu.jammed) ? 0u : 1u)
#define M6502_HISTORY_CONTEXT(kind, out16) vic20HistoryContext((uint8_t *)(out16))
#include "../../../../../m6502/wasm/m6502-history.c"

/*
 * --- The access profile's physical space: every byte by its CPU address (no two share one), but the I/O chips'
 * --- registers and the unconnected areas, which are not counted. Time in CPU cycles
 */
static inline int32_t vic20ProfilePhys(uint32_t address, uint8_t write) {
  const uint8_t kind = vic20Map[(address & 0xFFFFu) >> 10];
  if (kind == VIC20_MAP_OPEN || kind == VIC20_MAP_IO) return -1;
  if (write && kind != VIC20_MAP_RAM && kind != VIC20_MAP_COLOR) return -1;
  return (int32_t)(address & 0xFFFFu);
}
#define Z80_PROFILE_FLAG_BYTES 0x10000u
#define Z80_PROFILE_POOL_PAGES 8u
#define Z80_PROFILE_PHYS_READ(address) vic20ProfilePhys(address, 0u)
#define Z80_PROFILE_PHYS_WRITE(address) vic20ProfilePhys(address, 1u)
#define Z80_PROFILE_FRAME_TICKS() ((uint32_t)vic20Cpu.cycles)
#define Z80_PROFILE_PC() (vic20Cpu.pc)
#define Z80_PROFILE_SP() ((uint16_t)(0x0100u | vic20Cpu.s))
#define Z80_PROFILE_INTERRUPT_DEPTH() (m6502InterruptDepth(&vic20Cpu))
#define Z80_PROFILE_INT_IM2() 0u
#define Z80_PROFILE_MUTED() (m6502HistoryHeader.verifyState != 0u)
/* The Z80's HALT and DMA/snooze time hooks have no 6502 counterpart */
#pragma clang diagnostic ignored "-Wunused-function"
#include "../../../../../z80/wasm/z80-profile.c"

/* --- Drive 8's code coverage */
#include "../../../common/wasm/drive8-coverage.c"
