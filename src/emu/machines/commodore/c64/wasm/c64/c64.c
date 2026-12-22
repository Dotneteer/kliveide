/*
 * The Commodore 64 (`dev/plans/commodore/C64.md`, milestone M1). One translation unit: the shared 6502
 * core as a 6510, the PLA and memory (`c64-memory.c`), two CIAs (`cia6526.c`), the VIC-II (`vic2.c`), the
 * keyboard (`c64-input.c`), the frame loop and the exports. Read `../README.md` first.
 *
 * Klive's own code, written from the research pack `dev/research/commodore/` (C64_SYSTEM.md cited as
 * C64 §n, C64_VIC_II.md as VIC-II §n). Built by `dev/scripts/build-c64-wasm.cjs`.
 *
 * The time base (C64.md §3): one master tick is one phi0 cycle, executed as the VIC's phi1 half (its
 * access, the raster and border checks, 8 pixels, BA) and then phi2: a badline's c-access, or the CPU's
 * access (held by RDY = BA on a read), the CIAs' tick, the interrupt lines and the CPU's tick.
 */
#include "../../../../../m6502/wasm/m6502.h"

/* --- The CPU before `m6502.c`: the history hook names it */
static M6502 c64Cpu;

/* --- The execution history (`m6502-history.c`, COMMODORE_PLAN.md Phase 7f): the C64's CPU only, at every
   opcode fetch; drive 8's CPU records nothing yet (its debugger is step 7g) */
#include "../../../../../m6502/wasm/m6502-history.h"
#define M6502_HISTORY_HOOK(c) \
  do { \
    if (m6502HistoryHeader.enabled && (c) == &c64Cpu) m6502HistoryRecord((c), 0u); \
  } while (0)
/* --- The access profile (`z80-profile.c`, shared with the Z80 cores): its header before the core */
#define Z80_ALWAYS_INLINE static inline __attribute__((always_inline))
#include "../../../../../z80/wasm/z80-profile.h"

#include "../../../../../m6502/wasm/m6502.c"
#include "../../../common/wasm/cia6526.c"
#include "../../../common/wasm/via6522.c"
#include "../../../common/wasm/iec.c"
#include "../../../common/wasm/gcr-disk.c"

/* ------------------------------------------------------------------------------------------------
 * The debugger's two CPUs (IDE_INTEGRATION.md step 7g, DRIVE_1541.md D-6g5; the two-CPU bare machine
 * `test/harness/m6502/m6502-dual.c` proved the model): the C64's 6510 (index 0) and drive 8's 6502 (index 1),
 * each with its own breakpoint table and access log. One is the debug target: the in-core loop steps it and
 * checks its breakpoints; the other's breakpoints stop the machine at that CPU's instruction boundary, inside
 * the target's instruction. All of it is volatile debugging state.
 * ---------------------------------------------------------------------------------------------- */

/* --- The debug run's bus records */
static M6502AccessLog c64AccessLog;
static M6502AccessLog c64DriveAccessLog;
static uint8_t c64Capture;

static uint16_t c64DriveBreakpointFlags[0x10000];
/* The debug target: 0 the C64's CPU, 1 drive 8's */
static uint32_t c64DebugTarget;
/* The run's masks, for the other CPU's breakpoints */
static uint32_t c64RunMask;
static uint32_t c64RunAccessMask;
/* What the drain watches: 0 nothing, 1 the drive's breakpoints (the C64 is the target), 2 the end of a drive step */
static uint8_t c64DriveWatch;
/* The drain stopped at the drive's instruction boundary in the last cycle */
static uint8_t c64DriveHalt;
/* A drive stop left its instruction's accesses in the log for the host */
static uint8_t c64DriveLogShown;
/* The other CPU's breakpoint ended the step, and which CPU stopped the last run */
static uint8_t c64OtherStop;
static uint32_t c64StopCpu;

static uint32_t c64DriveAccessHit(uint32_t accessMask) {
  const uint32_t count = c64DriveAccessLog.count < M6502_ACCESS_LOG_CAPACITY ? c64DriveAccessLog.count : M6502_ACCESS_LOG_CAPACITY;
  for (uint32_t i = 0u; i < count; i++) {
    const uint32_t entry = c64DriveAccessLog.entries[i];
    const uint32_t bit = (entry & M6502_ACCESS_WRITE) != 0u ? 0x10u : 0x08u;
    if ((c64DriveBreakpointFlags[entry & 0xffffu] & bit & accessMask) != 0u) return 1u;
  }
  return 0u;
}

/* After a drive cycle that brought its CPU to an instruction boundary: stop there? */
static uint32_t c64DriveCheckStop(uint8_t sync, uint16_t pc, uint8_t wasSync) {
  if (wasSync || !sync) return 0u;
  if (c64DriveWatch == 2u) {
    c64DriveHalt = 1u;
    return 1u;
  }
  if ((c64DriveBreakpointFlags[pc] & c64RunMask) != 0u ||
      (c64RunAccessMask != 0u && c64DriveAccessHit(c64RunAccessMask) != 0u)) {
    c64DriveHalt = 1u;
    c64OtherStop = 1u;
    c64StopCpu = 1u;
    /* --- The host reads the instruction's accesses; the next step empties the log */
    c64DriveLogShown = 1u;
    return 1u;
  }
  c64DriveAccessLog.count = 0u;
  return 0u;
}

/*
 * Drive 8's code coverage (`dev/plans/commodore/ROM_ANNOTATIONS.md` Phase 5): what the drive's CPU did to each
 * address of its 64K, for the ROM annotation tools' code/data map of the DOS. Flags only, in the access profile's
 * bits (`Z80_PF_E/C/R/W`): the profile's time, counters and call tracker are the C64's CPU's, and its layout stays
 * the host's. Off by default; `c64SetDriveCoverage(1)` clears it and starts, a replay does not count. Volatile.
 */
static uint8_t c64DriveCoverageOn;
static uint8_t c64DriveCoverage[0x10000];
static __attribute__((noinline)) void c64DriveCoverageAccess(const M6502 *c);
static __attribute__((noinline)) void c64DriveCoverageCycle(const M6502 *c, uint8_t wasSync);

#define DRIVE1541_AFTER_SERVE(d)                                                              \
  do {                                                                                        \
    if (c64Capture && !(d)->cpu.dummy && !(d)->cpu.code)                                      \
      m6502AccessLogRecord(&c64DriveAccessLog, (d)->cpu.addr, (d)->cpu.data, !(d)->cpu.rw);   \
    if (c64DriveCoverageOn) c64DriveCoverageAccess(&(d)->cpu);                                \
  } while (0)
#define DRIVE1541_STOP_AFTER_CYCLE(d, wasSync)                                       \
  ((c64DriveCoverageOn ? c64DriveCoverageCycle(&(d)->cpu, (wasSync)) : (void)0),     \
   c64DriveWatch != 0u && c64DriveCheckStop((d)->cpu.sync, (d)->cpu.pc, (wasSync)) != 0u)
#include "../../../common/wasm/drive1541.c"
#include "../../../common/wasm/sid.c"

static Cia6526 c64Cia1;
static Cia6526 c64Cia2;
/* --- The IEC bus and drive 8 (`dev/plans/commodore/DRIVE_1541.md`, step 6c): attached by default, as a C64 with its
   1541; `c64SetDrive8` takes it off the bus (and its cost off the cycle) */
static Iec c64Iec;
static Drive1541 c64Drive8;
static uint8_t c64Drive8Attached = 1;
static uint8_t c64DriveRom[DRIVE1541_ROM_SIZE];
/* --- The disk in drive 8 (step 6d): its surface, uploaded by the image readers (`D64File.ts`); it stays in the
   drive over a power cycle */
static GcrDisk c64Disk8;
static const Drive1541 *c64BusDrive(void) { return c64Drive8Attached ? &c64Drive8 : 0; }

/* Defined below: the VIC's light-pen input (keys and CIA1 move it) and the side-effect-free peek */
static void c64UpdateLightPen(void);
uint32_t c64Peek(uint32_t address);

#include "c64-memory.c"
#include "vic2.c"

static Vic2 c64Vic;
static uint8_t c64Pixels[VIC2_MAX_LINE_PIXELS * VIC2_MAX_LINES];

#include "c64-input.c"
#include "c64-pot.c"
#include "c64-tape.c"
#include "c64-cart.c"

/* --- The SID (`../../../common/wasm/sid.c`): the digital part; POTX/POTY are `c64-pot.c`'s */
static Sid c64Sid;

/*
 * The clock and the power line per chip (VIC-II §1.2), for the TODs' power-line tick: PAL 17.734475 MHz /
 * 18, NTSC (315/22 MHz) / 14, PAL-N 14.328225 MHz / 14 (C64.md §10 Q8); 50 Hz mains except on NTSC
 */
static uint32_t c64CpuHz;
static uint32_t c64MainsHz;

#define C64_NOINLINE __attribute__((noinline))
/* The profile's hooks stay out of the cycle's code: the cycle pays a load and a branch while it is off */
#define C64_PROFILE_NOINLINE __attribute__((noinline))
#include "c64-audio.c"
static uint32_t c64TodAccumulator;

/*
 * Drive 8 runs lazily (C64.md §11, 8e) while nothing watches it: no debugger stop or step on it, no access capture,
 * no drive sounds (they sample its motor and head as time goes). Its cycles are owed then, and run before the host
 * touches the serial bus (CIA2's port A or its direction) and before any run returns to the host, so whatever reads
 * the machine sees the drive where the eager drain would have it. The drive's only input is the host's lines, which
 * stay as they are between those points, and the host's only view of the drive is CIA2's port A, so the order of
 * their cycles is the eager one; `test/c64-hw/drive-lazy.test.ts` proves it. A run of drive cycles in one go is
 * cheaper than one drain after every host cycle.
 */
#ifndef C64_DRIVE_LAZY
#define C64_DRIVE_LAZY 1
#endif
static inline uint8_t c64DriveLazy(void) {
#if C64_DRIVE_LAZY
  return (uint8_t)(c64DriveWatch == 0u && c64DebugTarget == 0u && !c64Capture && c64DriveSound.level == 0.0f);
#else
  return 0u;
#endif
}

/*
 * The SID runs lazily too, under the drive's condition (its sound samples the drive's mechanics while those sounds are
 * on): its cycles are owed and run in batches (`c64SidRunOwed`). The CPU meets the SID only at $D400-$D7FF, so
 * each access there runs what is owed first. C64_SID_LAZY=0 builds the reference that runs it every cycle.
 */
#ifndef C64_SID_LAZY
#define C64_SID_LAZY 1
#endif

/* Runs the drive cycles a lazy drive owes (nothing when it drains eagerly: a stop's cycles keep their place) */
static inline void c64DriveSync(void) {
  if (c64Drive8Attached && drive1541Owes(&c64Drive8) && c64DriveLazy()) drive1541Drain(&c64Drive8, &c64Iec);
}

/* Before a run returns to the host: whatever reads the machine sees every chip at the same cycle */
static inline void c64RunSync(void) {
  c64DriveSync();
  c64SidSync();
}

/*
 * The VICE testbench's "debug cartridge" (`testbench/readme.txt` in VICE's testprogs): a test writes its
 * result to $D7FF, $00 pass and $FF fail. Off unless a harness switches it on; then a write there ends
 * `c64RunUntilExit` and is kept as 0x100 | value.
 */
static uint8_t c64DebugCart;
static uint32_t c64DebugExit;

/* --- The light pen's own input (a pen, or port 1's fire button; Phase 5 wires the joystick) */
static uint8_t c64LightPenDown;

static uint8_t c64Restore;
static uint8_t c64FrameCompleted;
static uint8_t c64Chip;

/* ------------------------------------------------------------------------------------------------
 * The CPU's bus
 * ---------------------------------------------------------------------------------------------- */

static inline uint8_t c64IoRead(uint16_t address) {
  switch ((address >> 8) & 0x0F) {
    case 0x0:
    case 0x1:
    case 0x2:
    case 0x3:
      return vic2Read(&c64Vic, (uint8_t)address);
    case 0x4:
    case 0x5:
    case 0x6:
    case 0x7: {
      const uint8_t reg = (uint8_t)(address & 0x1F);
      c64SidSync();
      if (reg == 0x19 || reg == 0x1A) {
        /* --- The paddles (`c64-pot.c`); the value is on the SID's bus too */
        const uint8_t pot = c64PotRead(reg);
        c64Sid.busValue = pot;
        c64Sid.busTtl = c64Sid.model == SID_8580 ? SID_BUS_TTL_8580 : SID_BUS_TTL_6581;
        return pot;
      }
      return sidRead(&c64Sid, reg);
    }
    case 0x8:
    case 0x9:
    case 0xA:
    case 0xB:
      /* Colour RAM: the high nibble is the open bus (C64 §2.6, C64.md §10 Q4) */
      return (uint8_t)((c64ColorRam[address & 0x3FF] & 0x0F) | (c64Vic.lastPhi1 & 0xF0));
    case 0xC:
      c64UpdateCia1Pins();
      return cia6526Read(&c64Cia1, (uint8_t)address);
    case 0xD:
      /* --- Port A reads the serial bus: the drive catches up first */
      if ((address & 0x0Fu) == 0u) c64DriveSync();
      c64UpdateCia2Pins();
      return cia6526Read(&c64Cia2, (uint8_t)address);
    default:
      return c64CartIoRead(address); /* I/O1 and I/O2: the cartridge's, else the open bus (C64 §2.4) */
  }
}

static inline void c64IoWrite(uint16_t address, uint8_t value) {
  switch ((address >> 8) & 0x0F) {
    case 0x0:
    case 0x1:
    case 0x2:
    case 0x3:
      vic2Write(&c64Vic, (uint8_t)address, value);
      break;
    case 0x4:
    case 0x5:
    case 0x6:
    case 0x7:
      if (c64DebugCart && address == 0xD7FF) c64DebugExit = 0x100u | value;
      c64SidSync();
      sidWrite(&c64Sid, (uint8_t)address, value);
      break;
    case 0x8:
    case 0x9:
    case 0xA:
    case 0xB:
      c64ColorRam[address & 0x3FF] = (uint8_t)(value & 0x0F);
      break;
    case 0xC:
      cia6526Write(&c64Cia1, (uint8_t)address, value);
      c64UpdateLightPen();
      break;
    case 0xD: {
      const uint8_t reg = (uint8_t)(address & 0x0F);
      /* --- Port A drives the serial bus: the drive runs its owed cycles with the old lines first */
      if (reg == 0 || reg == 2) c64DriveSync();
      const uint8_t ddrChanged = (uint8_t)(reg == 2 && c64Cia2.ddra != value);
      cia6526Write(&c64Cia2, (uint8_t)address, value);
      if (reg == 0 || reg == 2) {
        c64GlueUpdate(ddrChanged);
        c64IecFromCia2();
      }
      break;
    }
    default:
      c64CartIoWrite(address, value);
      break;
  }
}

static inline uint8_t c64CpuRead(uint16_t address) {
  switch (c64ReadMap[address >> 12]) {
    case C64_MAP_RAM: return c64Ram[address];
    case C64_MAP_BASIC: return c64Basic[address & 0x1FFF];
    case C64_MAP_KERNAL: return c64Kernal[address & 0x1FFF];
    case C64_MAP_CHAR: return c64Chargen[address & 0x0FFF];
    case C64_MAP_IO: return c64IoRead(address);
    case C64_MAP_ROML: return c64CartCpuReadRomL(address);
    case C64_MAP_ROMH: return c64CartCpuReadRomH(address);
    default: return c64Vic.lastPhi1; /* the Ultimax holes */
  }
}

static inline void c64CpuWrite(uint16_t address, uint8_t value) {
  const uint8_t page = (uint8_t)(address >> 12);
  if (c64ReadMap[page] == C64_MAP_IO) {
    c64IoWrite(address, value);
  } else if (c64WriteRam[page]) {
    c64Ram[address] = value;
  } else if (c64ReadMap[page] == C64_MAP_ROML || c64ReadMap[page] == C64_MAP_ROMH) {
    /* Ultimax: the cartridge takes the write (an EasyFlash's flash) */
    c64CartWriteRom(c64ReadMap[page] == C64_MAP_ROMH, address, value);
  }
}

void c64SetCapture(uint32_t on) { c64Capture = (uint8_t)(on != 0); }

/* Serves the CPU's pending request; a read held by RDY is not made */
static inline void c64Serve(M6502 *c) {
  if (c->addr < 2) {
    /* The processor port; a write also reaches the RAM underneath, with the VIC's phi1 byte (C64 §2.4) */
    if (c->rw) {
      c->data = m6502PortRead(c, c->addr);
    } else {
      m6502PortWrite(c, c->addr, c->data);
      c64Ram[c->addr] = c64Vic.lastPhi1;
      c64RebuildMap();
    }
  } else if (c->rw) {
    c->data = c64CpuRead(c->addr);
  } else {
    c64CpuWrite(c->addr, c->data);
  }
  if (c64Capture && !c->dummy && !c->code) m6502AccessLogRecord(&c64AccessLog, c->addr, c->data, !c->rw);
}

/* An interrupt acknowledge in progress, for the profile: 0 none, 1 IRQ, 2 NMI */
static uint8_t c64ProfileAck;

/*
 * The access profile's view of the C64's CPU in one cycle (`z80-profile.c`, as the bare machine's
 * `test/harness/m6502/m6502-bare.c`): code fetches (the opcode once the tick knows no interrupt replaced it),
 * data accesses, the end of an instruction or an acknowledge, and the calls and returns the call tracker
 * follows. `before` runs before the CPU's access is served, `after` after its tick.
 */
static C64_PROFILE_NOINLINE void c64ProfileBefore(const M6502 *c) {
  if (c->rdy && c->rw) return;
  if (c->code && !c->sync) Z80_PROFILE_FETCH(c->addr, 0u);
  else if (!c->dummy && !c->code) {
    if (c->rw) Z80_PROFILE_READ(c->addr);
    else Z80_PROFILE_WRITE(c->addr);
  }
}

static C64_PROFILE_NOINLINE void c64ProfileAfter(const M6502 *c, uint8_t wasSync) {
  if (wasSync && !c->halted) {
    if (c->brkFlags & (M6502_BRK_IRQ | M6502_BRK_NMI)) {
      /* The sequence that replaced the opcode is an acknowledge, charged to no address */
      c64ProfileAck = (c->brkFlags & M6502_BRK_NMI) ? 2u : 1u;
      Z80_PROFILE_MARK();
      Z80_PROFILE_INT(c64ProfileAck == 2u);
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
    if (c64ProfileAck) {
      Z80_PROFILE_ACK_END(c64ProfileAck == 2u);
      c64ProfileAck = 0u;
    } else {
      Z80_PROFILE_END();
    }
  }
}

/* The CPU has waited at its opcode fetch for more than the cycle that brought it there (a badline's BA) */
static uint8_t c64SyncHeld;

/*
 * One master tick (C64.md §3). `driveLazy` (`c64DriveLazy`) and `profiling` (the access profile is on) are host
 * settings that hold through a run, so the plain frame loops pass them as constants (`c64CycleUnwatched`)
 */
static inline __attribute__((always_inline)) void c64CycleWith(const uint8_t driveLazy, const uint8_t profiling) {
  M6502 *c = &c64Cpu;
  /* --- Drive cycles a debugger stop left come first: they belong before this host cycle (a lazy drive owes them
     --- until `c64DriveSync`) */
  if (c64Drive8Attached && !driveLazy && drive1541Owes(&c64Drive8) && drive1541Drain(&c64Drive8, &c64Iec)) return;
  const uint8_t wasSync = c->sync;
  c64GlueClock++;
  vic2Phi1(&c64Vic);
  if (c64Vic.frameCompleted) {
    c64FrameCompleted = 1;
    c64SidSync();
    c64AudioFrameCompleted();
    c64CartFrame();
  }
  vic2Phi2(&c64Vic);
  /* A late glue-logic switch lands after the VIC's accesses of the cycle it is due in (both see the
     intermediate bank, as in VICE, whose VIC cycle makes both before its alarm) */
  c64GlueStep();
  c->rdy = c64Vic.ba;
  if (profiling) c64ProfileBefore(c);
  if (!(c->rdy && c->rw)) c64Serve(c);
  vic2RenderSecondHalf(&c64Vic); /* pixels 4-7, output during phi2: they see the CPU's write */
  /* --- The Datasette (step 7m): a pulse's end reaches CIA1's /FLAG before the CIA's tick */
  if (c64Tape.mode != CBM_TAPE_EMPTY) c64TapeCycle();
  cia6526Tick(&c64Cia1);
  cia6526Tick(&c64Cia2);
  c64PotTick();
  if (C64_SID_LAZY && driveLazy) {
    c64Sid.owed++;
  } else {
    sidClock(&c64Sid);
    c64AudioCycle();
  }
  c64TodAccumulator += c64MainsHz;
  if (c64TodAccumulator >= c64CpuHz) {
    c64TodAccumulator -= c64CpuHz;
    cia6526TodTick(&c64Cia1);
    cia6526TodTick(&c64Cia2);
  }
  c->irq = (uint8_t)(c64Vic.irq || c64Cia1.irq);
  /* /NMI is the wired OR of CIA2 and RESTORE (C64 §4.3) */
  c->nmi = (uint8_t)(c64Cia2.irq || c64Cia2.irqRose || c64Restore);
  c64Cia1.irqRose = c64Cia2.irqRose = 0;
  m6502Tick(c);
  if (profiling) c64ProfileAfter(c, wasSync);
  /* --- The opcode fetch held by RDY past the cycle it became due: not the instruction boundary a position names */
  c64SyncHeld = (uint8_t)(wasSync && c->sync);
  /* --- Drive 8 runs the cycles this one yields, after it: never ahead of the host (DRIVE_1541.md §5); a lazy one owes
     --- them */
  if (c64Drive8Attached) {
    if (driveLazy) c64Drive8.accumulator += c64Drive8.perHostCycle;
    else drive1541Tick(&c64Drive8, &c64Iec);
  }
}

static inline void c64Cycle(void) { c64CycleWith(c64DriveLazy(), z80ProfileHeader.enabled); }

/* Whether a plain run may take `c64CycleUnwatched`: nothing watches the drive or the CPU's accesses */
static inline uint8_t c64Unwatched(void) { return (uint8_t)(c64DriveLazy() && !z80ProfileHeader.enabled); }
static inline void c64CycleUnwatched(void) { c64CycleWith(1u, 0u); }

/* Cycles until the VIC completes a frame */
static void c64RunFrame(void) {
  if (c64Unwatched()) {
    do {
      c64CycleUnwatched();
    } while (!c64FrameCompleted);
  } else {
    do {
      c64Cycle();
    } while (!c64FrameCompleted);
  }
}

/*
 * The byte on the CPU's data bus in this phi2, which the VIC's data lines see while AEC is still high
 * (VIC-II §2.1): the byte the CPU reads (held by RDY, it reads anyway) or the byte it writes
 */
static uint8_t vic2CpuBus(void) {
  const M6502 *c = &c64Cpu;
  return c->rw ? (uint8_t)c64Peek(c->addr) : c->data;
}

/*
 * The VIC's internal data bus in a phi2 it does not own yet (AEC still high): pulled up to $FF, unless the CPU
 * reads or writes a VIC register in that phi2, which puts the byte on it (the testprogs' sb_sprite_fetch
 * readme; spriteenable2: sprite 0's first byte is $FF while the CPU, held by RDY, reads an opcode from RAM)
 */
static uint8_t vic2InternalBus(void) {
  const M6502 *c = &c64Cpu;
  const uint16_t a = c->addr;
  if (a < 0xD000 || a > 0xD3FF || c64ReadMap[0xD] != C64_MAP_IO) return 0xFF;
  return c->rw ? (uint8_t)c64Peek(a) : c->data;
}

/*
 * The VIC's LP input (C64 §4, VIC-II §5.3): CIA1's PB4 line, which the CIA, the keyboard matrix and
 * port 1's fire button pull low, and the light pen itself. Evaluated when one of them changes.
 */
static void c64UpdateLightPen(void) {
  c64UpdateCia1Pins();
  const uint8_t pb4 = (uint8_t)(cia6526PortB(&c64Cia1) & 0x10);
  vic2LightPen(&c64Vic, (uint8_t)(pb4 && !c64LightPenDown));
}

/* ------------------------------------------------------------------------------------------------
 * The machine's exports
 * ---------------------------------------------------------------------------------------------- */

uint8_t *c64RamPtr(void) { return c64Ram; }
uint8_t *c64BasicPtr(void) { return c64Basic; }
uint8_t *c64KernalPtr(void) { return c64Kernal; }
/* Drive 8 (DRIVE_1541.md, step 6c): its DOS ROM (16K), attached or not, and views for tests and the debugger */
uint8_t *c64DriveRomPtr(void) { return c64DriveRom; }
void c64SetDrive8(uint32_t attached) { c64Drive8Attached = (uint8_t)(attached != 0); }
uint32_t c64GetDrive8(void) { return c64Drive8Attached; }
uint32_t c64GetDrivePc(void) { return c64Drive8.cpu.pc; }
uint32_t c64GetDriveCycles(void) { return (uint32_t)c64Drive8.cycles; }
uint32_t c64DrivePeek(uint32_t address) { return drive1541Peek(&c64Drive8, (uint16_t)address); }
uint8_t *c64DriveRamPtr(void) { return c64Drive8.ram; }
uint32_t c64GetDriveHalfTrack(void) { return c64Drive8.head.halfTrack; }
/* VIA2's port B pins: the stepper, the motor (PB2), the LED (PB3), the density */
uint32_t c64GetDriveVia2PortB(void) { return via6522PinsB(&c64Drive8.via2); }
/* The disk (step 6d): write a half-track's bytes at `c64DiskTrackPtr(halfTrack)` (`c64DiskTrackBytes` at most), set
   its length in bits, then insert; a length of 0 leaves the half-track without flux */
uint8_t *c64DiskTrackPtr(uint32_t halfTrack) { return c64Disk8.data[halfTrack % GCR_HALF_TRACKS]; }
uint32_t c64DiskTrackBytes(void) { return GCR_TRACK_BYTES; }
void c64DiskSetTrackBits(uint32_t halfTrack, uint32_t bits) {
  const uint32_t max = GCR_TRACK_BYTES * 8u;
  c64Disk8.bits[halfTrack % GCR_HALF_TRACKS] = bits < max ? bits : max;
}
void c64DiskInsert(uint32_t writeProtected) {
  drive1541SenseCancel(&c64Drive8);
  c64Disk8.inserted = 1;
  for (uint32_t i = 0; i < GCR_HALF_TRACKS; i++) c64Disk8.dirty[i] = 0;
  c64Disk8.writeProtected = (uint8_t)(writeProtected != 0);
  drive1541DiskChanged(&c64Drive8);
}
/* Reading the disk back (step 6e): `c64DiskFlush` puts a write in progress into its track first; a track written since
   the upload is dirty */
void c64DiskFlush(void) { drive1541FlushWrite(&c64Drive8); }
uint32_t c64DiskGetTrackBits(uint32_t halfTrack) { return c64Disk8.bits[halfTrack % GCR_HALF_TRACKS]; }
uint32_t c64DiskIsDirty(uint32_t halfTrack) { return c64Disk8.dirty[halfTrack % GCR_HALF_TRACKS]; }
uint32_t c64DiskIsInserted(void) { return c64Disk8.inserted; }
/* The written tracks taken (step 6f): the machine has published them */
void c64DiskClearDirty(void) {
  for (uint32_t i = 0; i < GCR_HALF_TRACKS; i++) c64Disk8.dirty[i] = 0;
}
void c64DiskEject(void) {
  drive1541SenseCancel(&c64Drive8);
  c64Disk8.inserted = 0;
  for (uint32_t i = 0; i < GCR_HALF_TRACKS; i++) c64Disk8.bits[i] = 0;
  drive1541DiskChanged(&c64Drive8);
}
/* The user's disk change (step 6f): the sensor sequence plays, then the disk uploaded before this call (`insert`)
   is in reach, or none is. `c64DiskInsert`/`c64DiskEject` change the disk at once, without the sequence */
void c64DiskChange(uint32_t insert, uint32_t writeProtected) {
  if (!insert)
    for (uint32_t i = 0; i < GCR_HALF_TRACKS; i++) c64Disk8.bits[i] = 0;
  for (uint32_t i = 0; i < GCR_HALF_TRACKS; i++) c64Disk8.dirty[i] = 0;
  c64Disk8.writeProtected = (uint8_t)(writeProtected != 0);
  drive1541ChangeDisk(&c64Drive8, (uint8_t)(insert != 0));
}
/* Drive cycles left in the disk-change sequence (0: none playing) */
uint32_t c64DiskChangeCycles(void) {
  const Drive1541 *d = &c64Drive8;
  if (!d->sensePhase) return 0;
  uint32_t left = d->senseCycles;
  if (d->sensePhase == DRIVE1541_SENSE_DETACH && d->senseInsert) left += DRIVE1541_BETWEEN_CYCLES + DRIVE1541_ATTACH_CYCLES;
  else if (d->sensePhase == DRIVE1541_SENSE_BETWEEN) left += DRIVE1541_ATTACH_CYCLES;
  return left;
}
/* The write-protect tab, changed with the disk in (the sensor follows at once) */
void c64DiskSetWriteProtected(uint32_t value) { c64Disk8.writeProtected = (uint8_t)(value != 0); }

uint8_t *c64ChargenPtr(void) { return c64Chargen; }
uint8_t *c64ColorRamPtr(void) { return c64ColorRam; }
uint8_t *c64PixelsPtr(void) { return c64Pixels; }

/* The frame buffer's size: every cycle's 8 pixels of every line (the host crops the TV window) */
uint32_t c64GetScreenWidth(void) { return (uint32_t)c64Vic.cyclesPerLine * 8u; }
uint32_t c64GetScreenHeight(void) { return c64Vic.linesPerFrame; }
uint32_t c64GetFrameCycles(void) { return (uint32_t)c64Vic.cyclesPerLine * c64Vic.linesPerFrame; }
uint32_t c64GetFrameCompleted(void) { return c64FrameCompleted; }
uint32_t c64GetFrames(void) { return c64Vic.frames; }
uint32_t c64GetRasterLine(void) { return c64Vic.line; }
uint32_t c64GetRasterCycle(void) { return c64Vic.cycle; }
uint32_t c64GetVicBank(void) { return (uint32_t)(c64VicBankBase() >> 14); }
uint32_t c64GetReadMap(uint32_t page) { return c64ReadMap[page & 15u]; }

/* The sprites' state, for the harness and the VIC-II panel: masks (bit n = sprite n) and sprite n's counters */
uint32_t c64GetSpriteDma(void) { return c64Vic.spriteDma; }
uint32_t c64GetSpriteDisplay(void) {
  uint32_t mask = 0;
  for (uint32_t n = 0; n < 8u; n++) mask |= c64Vic.sprite[n].display ? 1u << n : 0u;
  return mask;
}
uint32_t c64GetSpriteMc(uint32_t n) { return c64Vic.sprite[n & 7u].mc; }
uint32_t c64GetSpriteMcbase(uint32_t n) { return c64Vic.sprite[n & 7u].mcbase; }
uint32_t c64GetSpriteExpFlop(uint32_t n) { return c64Vic.sprite[n & 7u].expFlop; }

/* The VIC's line buffer (character | colour << 8) and its revision */
uint32_t c64GetVicMatrix(uint32_t i) { return i < 40u ? c64Vic.matrix[i] : 0u; }
uint32_t c64GetVicChip(void) { return c64Vic.chip; }
/* The X at the start of cycle `cycle`'s phi1 (1-based): the frame buffer's pixel k of that cycle is X + 4 + k */
uint32_t c64GetCycleX(uint32_t cycle) { return cycle >= 1u && cycle <= c64Vic.cyclesPerLine ? c64Vic.table[cycle - 1u].x : 0u; }
uint32_t c64GetXWrap(void) { return c64Vic.xWrap; }
uint32_t c64GetVicOldLuma(void) { return c64Vic.oldLuma; }
uint32_t c64GetCpuHz(void) { return c64CpuHz; }

/* The VIC-II panel (IDE_INTEGRATION.md step 7i): a register as a read returns it, without clearing the collision
   latches; the display logic's counters; the last p-access of sprite n; the raster compare value; and the
   state flags (C64_VIC_FLAG_* in `C64DebugState.ts`): bit 0 display state, 1 badline, 2 BA low, 3 AEC low (the
   CPU is off the bus: the fourth BA-low cycle on), 4 the main border, 5 the vertical border, 6 /IRQ asserted,
   7 the light pen not triggered yet this frame */
uint32_t c64GetVicRegister(uint32_t reg) { return vic2Peek(&c64Vic, (uint8_t)reg); }
uint32_t c64GetVicVc(void) { return c64Vic.vc; }
uint32_t c64GetVicVcBase(void) { return c64Vic.vcbase; }
uint32_t c64GetVicRc(void) { return c64Vic.rc; }
uint32_t c64GetVicVmli(void) { return c64Vic.vmli; }
uint32_t c64GetVicRasterCompare(void) { return c64Vic.rasterCompare; }
uint32_t c64GetSpritePointer(uint32_t n) { return c64Vic.sprite[n & 7u].pointer; }
uint32_t c64GetVicFlags(void) {
  return (c64Vic.display ? 0x01u : 0u) | (c64Vic.badline ? 0x02u : 0u) | (c64Vic.ba ? 0x04u : 0u) |
         (c64Vic.baLowCycles > 3 ? 0x08u : 0u) | (c64Vic.mainBorder ? 0x10u : 0u) | (c64Vic.vBorder ? 0x20u : 0u) |
         (c64Vic.irq ? 0x40u : 0u) | (c64Vic.lpArmed ? 0x80u : 0u);
}

/* The CIA and SID panels (IDE_INTEGRATION.md step 7j): a field of CIA `n` (0 = CIA 1, 1 = CIA 2) or of the SID,
   read without side effects (a read of the ICR, the TOD or OSC3/ENV3 through the bus has some). The field numbers
   are C64_CIA_F_* and C64_SID_F_* in `C64DebugState.ts`; keep the two lists in step. */
uint32_t c64GetCiaField(uint32_t n, uint32_t field) {
  const Cia6526 *c = n ? &c64Cia2 : &c64Cia1;
  switch (field) {
    case 0: return c->pra;
    case 1: return c->prb;
    case 2: return c->ddra;
    case 3: return c->ddrb;
    case 4: return cia6526PortA(c);
    case 5: return cia6526PortB(c);
    case 6: return c->a.counter;
    case 7: return c->a.latch;
    case 8: return c->a.cr;
    case 9: return c->b.counter;
    case 10: return c->b.latch;
    case 11: return c->b.cr;
    case 12: return c->icr & 0x1Fu;
    case 13: return c->mask;
    case 14: return c->irq;
    case 15: case 16: case 17: case 18: return c->tod[field - 15u];
    case 19: case 20: case 21: case 22: return c->alarm[field - 19u];
    case 23: return c->todStopped;
    case 24: return c->todLatched;
    case 25: return c->sdr;
    case 26: return c->bits;
    case 27: return c->newModel;
    case 28: return c->a.toggle;
    case 29: return c->b.toggle;
    default: return 0;
  }
}

/* A field of SID voice `v` (0-2), or of the chip with v = 3 */
uint32_t c64GetSidField(uint32_t v, uint32_t field) {
  if (v < 3u) {
    const SidVoice *x = &c64Sid.voice[v];
    switch (field) {
      case 0: return x->freq;
      case 1: return x->pw;
      case 2: return x->control;
      case 3: return x->attackDecay;
      case 4: return x->sustainRelease;
      case 5: return x->envelope;
      case 6: return x->state;
      case 7: return x->waveformOutput;
      case 8: return x->accumulator;
      default: return 0;
    }
  }
  switch (field) {
    case 0: return c64Sid.model;
    case 1: return (uint32_t)((c64Sid.fcHi << 3) | (c64Sid.fcLo & 7u));
    case 2: return c64Sid.resFilt;
    case 3: return c64Sid.modeVol;
    default: return 0;
  }
}

/* The drive panel (IDE_INTEGRATION.md step 7k): a field of drive 8's VIA `n` (0 = VIA1 on the serial bus, 1 = VIA2
   on the disk) or of the drive, read without side effects (a VIA read through the bus clears flags). The field
   numbers are C64_VIA_F_* and C64_DRIVE_F_* in `C64DebugState.ts`; keep the lists in step. */
uint32_t c64GetViaField(uint32_t n, uint32_t field) {
  const Via6522 *v = n ? &c64Drive8.via2 : &c64Drive8.via1;
  switch (field) {
    case 0: return v->ora;
    case 1: return v->orb;
    case 2: return v->ddra;
    case 3: return v->ddrb;
    case 4: return via6522PinsA(v);
    case 5: return via6522PinsB(v);
    case 6: return v->t1Counter;
    case 7: return v->t1Latch;
    case 8: return v->t2Counter;
    case 9: return v->t2LatchLow;
    case 10: return v->acr;
    case 11: return v->pcr;
    case 12: return via6522IfrRead(v);
    case 13: return v->ier;
    case 14: return v->sr;
    case 15: return v->srCount;
    case 16: return v->irq;
    case 17: return v->ca1In;
    case 18: return via6522Ca2(v);
    case 19: return v->cb1In;
    case 20: return via6522Cb2(v);
    case 21: return v->t1Armed;
    case 22: return v->t2Armed;
    default: return 0;
  }
}

/* A field of drive 8's head, disk and mechanics. The read logic runs lazily (`gcr-disk.c`): what it latched (the
   byte, BYTE READY, SYNC) is current to the drive's last cycle, while the angle and the bit cell are brought to that
   cycle here, in closed form, without moving the head's own state. */
uint32_t c64GetDriveField(uint32_t field) {
  const Drive1541 *d = &c64Drive8;
  const GcrHead *h = &d->head;
  const uint64_t now = d->cycles * 16u;
  const uint32_t ahead = (h->motor && now > h->time) ? (uint32_t)(now - h->time) : 0;
  switch (field) {
    case 0: return c64Drive8Attached;
    case 1: return h->halfTrack;
    case 2: return h->motor;
    case 3: return (uint32_t)((via6522PinsB(&d->via2) >> 3) & 1u);   /* the LED: PB3 */
    case 4: return h->ds;
    case 5: return h->sync;
    case 6: return h->byte;
    case 7: return h->byteReady;
    case 8: return h->writeMode;
    case 9: return h->length;
    case 10: return (uint32_t)((h->rot + (uint64_t)ahead) % GCR_REV);
    case 11:
      if (!h->length) return 0;
      return (uint32_t)((h->cell + ((uint64_t)h->acc + (uint64_t)ahead * h->length) / GCR_REV) % h->length);
    case 12: return d->disk ? d->disk->inserted : 0;
    case 13: return d->disk ? d->disk->writeProtected : 0;
    case 14: {
      uint32_t dirty = 0;
      if (d->disk) for (uint32_t i = 0; i < GCR_HALF_TRACKS; i++) dirty += d->disk->dirty[i] ? 1u : 0;
      return dirty;
    }
    case 15: return d->sensePhase;
    case 16: return via6522Ca2(&d->via2);   /* SOE: BYTE READY reaches the CPU's SO pin */
    case 17: return d->device;
    case 18: return (uint32_t)(via6522PinsB(&d->via2) & 3u);   /* the stepper's energised phase */
    default: return 0;
  }
}

/* The CIAs' model (C64 §3.3): 0 = the old 6526 (breadbins), 1 = the new 6526A (C64C) */
void c64SetCiaModel(uint32_t newModel) {
  c64Cia1.newModel = (uint8_t)(newModel != 0);
  c64Cia2.newModel = (uint8_t)(newModel != 0);
}

/* The glue logic between CIA2 and the VIC's bank: 0 = discrete (breadbin), 1 = the C64C's custom IC; c64Init
   picks it from the chip (the 8565/8562 come with the custom IC) */
void c64SetGlueLogic(uint32_t custom) { c64GlueCustom = (uint8_t)(custom != 0); }

/* The graphics sequencer's mode stages (`vic2.c`, vic2Stages): the group pixel (0-8) at which a rising or
   falling MCM/ECM/BMM reaches a stage, per chip (`c64Init`'s ids); for measuring them against the testprogs */
void c64SetVicStage(uint32_t chip, uint32_t index, uint32_t pixel) {
  if (chip < 7u && index < VIC2_ST_COUNT && pixel <= (index >= VIC2_ST_XE_R ? 15u : 8u)) vic2Stages[chip][index] = (uint8_t)pixel;
}
uint32_t c64GetVicStage(uint32_t chip, uint32_t index) {
  return chip < 7u && index < VIC2_ST_COUNT ? vic2Stages[chip][index] : 0u;
}

/* The light pen pressed (1) or lifted */
void c64SetLightPen(uint32_t down) {
  c64LightPenDown = (uint8_t)(down != 0);
  c64UpdateLightPen();
}

/* Power on: RAM pattern, chips reset, the CPU's reset sequence pending. The ROMs stay as uploaded. */
void c64Init(uint32_t chip) {
  c64Chip = (uint8_t)chip;
  switch (chip) {
    case VIC2_6567R8:
    case VIC2_6567R56A:
    case VIC2_8562:
      c64CpuHz = 1022727u;
      c64MainsHz = 60u;
      break;
    case VIC2_6572:
      c64CpuHz = 1023445u;
      c64MainsHz = 50u;
      break;
    default:
      c64CpuHz = 985249u;
      c64MainsHz = 50u;
      break;
  }
  c64LightPenDown = 0;
  c64PotReset();
  c64InitRam();
  m6502Init(&c64Cpu, M6502_6510);
  /* The port's pins on the board (C64 §6.1), as Lorenz's CPUPORT reads them back: P0-P2 are pulled up; P4,
     the cassette sense, is high with no Datasette (PLAY not pressed); P5, the cassette motor, reads low as
     an input (the motor driver pulls it down); P3, the cassette write line, has no pull, so like the
     unconnected P6/P7 it keeps the level it was last driven with (then fades). All inputs after $FF: $DF;
     after $00: $17 */
  c64Cpu.portConnected = 0x37;
  c64Cpu.portFloating = 0xC8;
  c64Cpu.portIn = 0xDF;
  /* --- The deck is not part of the machine: a tape in it keeps PLAY held over a power-on */
  c64TapeApplySense();
  /* The C64's ANE/LXA constants (CPU §6.3, CPU_6502_CORE.md) */
  c64Cpu.aneMagic = 0xEF;
  c64Cpu.lxaMagic = 0xEE;
  cia6526Reset(&c64Cia1);
  cia6526Reset(&c64Cia2);
  c64GlueCustom = (uint8_t)(chip == VIC2_8565 || chip == VIC2_8562);
  c64GlueReset();
  vic2Reset(&c64Vic, c64Chip, c64Pixels);
  /* --- The board's SID: a 6581 with the NMOS VIC-IIs, an 8580 in the C64C (C64.md §2; `c64SetSidModel`) */
  sidReset(&c64Sid, (chip == VIC2_8565 || chip == VIC2_8562) ? SID_8580 : SID_6581);
  c64AudioReset();
  c64ClearKeys();
  c64Restore = 0;
  c64TodAccumulator = 0;
  c64FrameCompleted = 0;
  /* --- The cartridge is not part of the machine: it stays in the port over a power-on, its registers cleared */
  c64CartPowerOn();
  c64CartReset();
  m6502Reset(&c64Cpu);
  /* --- The IEC bus and drive 8, on the host's crystal (PAL 17.734475 MHz / 18, NTSC 14.318181 MHz / 14, PAL-N
     14.328225 MHz / 14) */
  iecReset(&c64Iec);
  c64IecFromCia2();
  const uint32_t crystal = c64CpuHz == 1022727u ? 14318181u : c64CpuHz == 1023445u ? 14328225u : 17734475u;
  drive1541PowerOn(&c64Drive8, c64DriveRom, &c64Disk8, 8, crystal, c64CpuHz == 985249u ? 18u : 14u);
  m6502Reset(&c64Drive8.cpu);
}

/* The RESET line: the CPU, the CIAs and the VIC restart; RAM keeps its contents */
void c64Reset(void) {
  c64RunSync();
  cia6526Reset(&c64Cia1);
  cia6526Reset(&c64Cia2);
  c64GlueReset();
  vic2Reset(&c64Vic, c64Chip, c64Pixels);
  c64Cpu.portDdr = 0;
  c64Cpu.portData = 0;
  /* --- The port carries /RESET: the cartridge's registers clear, its lines go back (and the maps with them) */
  c64CartReset();
  m6502Reset(&c64Cpu);
  /* --- The serial bus carries RESET: the drives restart too */
  c64IecFromCia2();
  drive1541Reset(&c64Drive8);
}

/* Runs until the VIC starts the next frame (raster line 0, cycle 1) */
void c64ExecuteFrame(void) {
  c64DriveWatch = 0u;
  c64AudioTakeFrame();
  c64FrameCompleted = 0;
  c64RunFrame();
  c64RunSync();
}

/* The debug cartridge (test harnesses only) */
void c64SetDebugCart(uint32_t on) {
  c64DebugCart = (uint8_t)(on != 0);
  c64DebugExit = 0;
}
uint32_t c64GetDebugExit(void) { return c64DebugExit; }

/* Runs until a debug-cartridge write or `maxCycles` ticks; returns the ticks run */
uint32_t c64RunUntilExit(uint32_t maxCycles) {
  c64DriveWatch = 0u;
  uint32_t i = 0;
  c64AudioTakeFrame();
  while (i < maxCycles && !c64DebugExit) {
    c64Cycle();
    i++;
  }
  c64RunSync();
  return i;
}

/* Runs `cycles` master ticks */
void c64Run(uint32_t cycles) {
  c64DriveWatch = 0u;
  c64AudioTakeFrame();
  for (uint32_t i = 0; i < cycles; i++) c64Cycle();
  c64RunSync();
}

/*
 * One instruction: ticks until its opcode fetch is served, then until the next one is pending (a jammed
 * CPU: one tick). The VIC-II's BA can hold the CPU on an opcode fetch for up to 43 cycles (a badline):
 * SYNC stays up while the fetch is held, so waiting for SYNC alone would return without running anything.
 * Called mid-instruction (after a plain frame), it finishes that instruction.
 */
static void c64DebugStep(void);

void c64ExecuteInstruction(void) {
  /* --- From the host: one instruction of the debug target; no breakpoint of the other CPU stops it */
  c64RunMask = 0u;
  c64RunAccessMask = 0u;
  c64StopCpu = c64DebugTarget;
  c64DebugStep();
}

/* One instruction of the C64's CPU; with `c64DriveWatch` 1, a drive breakpoint ends it early (`c64OtherStop`) */
static void c64StepC64(void) {
  c64AudioTakeFrame();
  c64FrameCompleted = 0;
  c64AccessLog.count = 0;
  c64DriveHalt = 0u;
  do {
    c64Cycle();
    if (c64DriveHalt) return;
  } while (c64Cpu.sync && !c64Cpu.jammed);
  while (!c64Cpu.sync && !c64Cpu.jammed) {
    c64Cycle();
    if (c64DriveHalt) return;
  }
}

/* Selects the debug target (0 the C64's CPU, 1 drive 8's) */
void c64SetDebugTarget(uint32_t cpu) { c64DebugTarget = cpu != 0u ? 1u : 0u; }
uint32_t c64GetDebugTarget(void) { return c64DebugTarget; }
/* Which CPU ended the last debug run or step: its breakpoint, or the target's own stop */
uint32_t c64GetStopCpu(void) { return c64StopCpu; }
uint16_t *c64DriveBreakpointFlagsPtr(void) { return c64DriveBreakpointFlags; }

/*
 * Whether the machine stands where a history position names exactly: the C64's CPU at the instruction boundary
 * it just reached (not still held there by RDY), the drive owing no cycles. A drive stop is inside a C64
 * instruction or cycle, which the 6502 recorder's positions cannot name (the timeline ends there).
 */
uint32_t c64GetPositionExact(void) {
  if (!c64Cpu.sync || c64SyncHeld) return 0u;
  return c64Drive8Attached && drive1541Owes(&c64Drive8) ? 0u : 1u;
}

/*
 * Finishes the instruction a plain frame stopped in (`c64ExecuteFrame` ends on a cycle, not on an
 * instruction boundary), so the debugger and the host see whole instructions; nothing when the CPU is at
 * a boundary already. Leaves the frame-completed flag as it is, and the finished frame's samples: its cycles
 * join them (`c64AudioTakeFrame`).
 */
void c64FinishInstruction(void) {
  c64DriveWatch = 0u;
  while (!c64Cpu.sync && !c64Cpu.jammed) c64Cycle();
  c64RunSync();
}

/*
 * The host's frame (COMMODORE_PLAN.md Phase 7f): `c64ExecuteFrame`, then the instruction it ended in finished,
 * as the machine's plain run makes it - so every host frame ends on an instruction boundary, where a
 * reverse-debugging position names one point (`m6502-history.c`). An armed replay target stops it at the
 * first instruction boundary at or past the target (REVERSE_DEBUGGING_PLAN D4).
 */
static void c64HostFrame(void);
void c64ExecuteHostFrame(void) {
  c64HostFrame();
  c64RunSync();
}
static void c64HostFrame(void) {
  c64DriveWatch = 0u;
  c64AudioTakeFrame();
  c64FrameCompleted = 0;
  if (m6502HistoryHeader.stopState != 0u) {
    if (m6502HistoryStopNow() != 0u) return;
    do {
      c64Cycle();
      if (c64Cpu.sync && m6502HistoryStopNow() != 0u) return;
    } while (!c64FrameCompleted);
  } else {
    c64RunFrame();
  }
  while (!c64Cpu.sync && !c64Cpu.jammed) c64Cycle();
}

void c64SetRestore(uint32_t down) { c64Restore = (uint8_t)(down != 0); }

/* The SID chip: 0 the 6581, 1 the 8580; a power-on of the SID (its state as after power-up) */
void c64SetSidModel(uint32_t model) { sidReset(&c64Sid, (uint8_t)(model ? SID_8580 : SID_6581)); }
uint32_t c64GetSidModel(void) { return c64Sid.model; }
/* The envelope's pipeline lengths (`sid.c`, `sidTiming`), for measurements */
void c64SetSidTiming(uint32_t index, uint32_t value) { sidSetTiming(index, value); }

/* The CPU's view of a byte, without side effects (I/O registers as they read, without clearing) */
uint32_t c64Peek(uint32_t address) {
  address &= 0xFFFFu;
  if (address < 2) return address == 0 ? c64Cpu.portDdr : (uint32_t)(c64Cpu.portData | (uint8_t)~c64Cpu.portDdr);
  switch (c64ReadMap[address >> 12]) {
    case C64_MAP_IO:
      switch ((address >> 8) & 0x0F) {
        case 0x0:
        case 0x1:
        case 0x2:
        case 0x3: {
          const uint8_t reg = (uint8_t)(address & 0x3F);
          return reg == 0x1E || reg == 0x1F ? c64Vic.reg[reg] : vic2Read(&c64Vic, reg);
        }
        case 0x8:
        case 0x9:
        case 0xA:
        case 0xB:
          return c64ColorRam[address & 0x3FF];
        case 0xC:
        case 0xD: {
          const Cia6526 *cia = (address & 0x100) ? &c64Cia2 : &c64Cia1;
          const uint8_t reg = (uint8_t)(address & 0x0F);
          if (reg == 0x0D) return (uint32_t)(cia->icr & 0x9F); /* the flags and bit 7, without the read's effects */
          if (reg >= 0x08 && reg <= 0x0B) return cia->tod[reg - 8];
          /* (the other registers read without side effects) */
          return cia6526Read((Cia6526 *)cia, reg);
        }
        case 0x4:
        case 0x5:
        case 0x6:
        case 0x7: {
          /* POTX/POTY without counting the read (`c64PotRead`), the SID without its bus effect */
          const uint8_t reg = (uint8_t)(address & 0x1F);
          if (reg == 0x19 || reg == 0x1A) return c64PotLatch[reg == 0x1A ? 1 : 0];
          c64SidSync();
          return sidPeek(&c64Sid, reg);
        }
        default:
          return c64IoRead((uint16_t)address);
      }
    /* A flash chip's status without the read's toggle */
    case C64_MAP_ROML: return c64CartReadRomL((uint16_t)address);
    case C64_MAP_ROMH: return c64CartReadRomH((uint16_t)address);
    default:
      return c64CpuRead((uint16_t)address);
  }
}

/* ------------------------------------------------------------------------------------------------
 * The debugger's side (CPU_NEUTRAL_DEBUGGING.md §2): the 6502's exports, the shared in-core debug loop
 * and the shared condition evaluator
 * ---------------------------------------------------------------------------------------------- */

/* Every CPU export takes the CPU's index first: 0 the C64's, 1 drive 8's (`m6502-cpu-exports.c`'s indexed mode) */
#define M6502_EXPORT_PREFIX c64
#define M6502_EXPORT_CPU_AT(index) ((index) != 0u ? &c64Drive8.cpu : &c64Cpu)
#define M6502_EXPORT_ACCESS_LOG_AT(index) ((index) != 0u ? &c64DriveAccessLog : &c64AccessLog)
#include "../../../../../m6502/wasm/m6502-cpu-exports.c"

static inline uint32_t c64AccessHit(const uint16_t *flags, uint32_t accessMask) {
  const uint32_t count = c64AccessLog.count < M6502_ACCESS_LOG_CAPACITY ? c64AccessLog.count : M6502_ACCESS_LOG_CAPACITY;
  for (uint32_t i = 0u; i < count; i++) {
    const uint32_t entry = c64AccessLog.entries[i];
    const uint32_t bit = (entry & M6502_ACCESS_WRITE) != 0u ? 0x10u : 0x08u;
    if ((flags[entry & 0xffffu] & bit & accessMask) != 0u) return 1u;
  }
  return 0u;
}

/* --- A run of the in-core loop: the masks, and the drive's breakpoints watched while the C64 is the target */
static inline void c64DebugBegin(uint32_t mask, uint32_t accessMask) {
  c64RunMask = mask;
  c64RunAccessMask = accessMask;
  c64StopCpu = c64DebugTarget;
  c64OtherStop = 0u;
}

#define Z80_DEBUG_LOOP_PREFIX c64
#define Z80_DEBUG_LOOP_PC() (c64DebugTarget != 0u ? c64Drive8.cpu.pc : c64Cpu.pc)
#define Z80_DEBUG_LOOP_STEP() c64DebugStep()
#define Z80_DEBUG_LOOP_HISTORY_STOP_NOW() m6502HistoryStopNow()
#define Z80_DEBUG_LOOP_FRAME_COMPLETED c64FrameCompleted
#define Z80_DEBUG_LOOP_STOP() c64OtherStop
#define Z80_DEBUG_LOOP_FLAGS(pc) (c64DebugTarget != 0u ? c64DriveBreakpointFlags[pc] : c64BreakpointFlags[pc])
#define Z80_DEBUG_LOOP_BEGIN(extraStop, mask, accessMask) c64DebugBegin(mask, accessMask)
#define Z80_DEBUG_LOOP_ACCESS_HIT(accessMask) \
  (c64DebugTarget != 0u ? c64DriveAccessHit(accessMask) : c64AccessHit(c64BreakpointFlags, accessMask))
#include "../../../../../z80/wasm/z80-debug-loop.c"

/*
 * One instruction of drive 8's CPU: whole machine cycles until the drive reaches its next instruction boundary,
 * where the drain stops (the C64's CPU is then anywhere in its instruction). The C64's breakpoints end it early,
 * at the C64's instruction boundary (`c64OtherStop`). Nothing when the drive is detached or jammed.
 */
static void c64StepDrive(void) {
  if (!c64Drive8Attached || c64Drive8.cpu.jammed) return;
  c64AudioTakeFrame();
  c64FrameCompleted = 0;
  c64DriveAccessLog.count = 0;
  c64DriveHalt = 0u;
  c64DriveWatch = 2u;
  for (;;) {
    const uint8_t was = c64Cpu.sync;
    c64Cycle();
    if (c64DriveHalt || c64Drive8.cpu.jammed) break;
    if (!was && c64Cpu.sync && !c64Cpu.jammed) {
      if ((c64BreakpointFlags[c64Cpu.pc] & c64RunMask) != 0u ||
          (c64RunAccessMask != 0u && c64AccessHit(c64BreakpointFlags, c64RunAccessMask) != 0u)) {
        c64OtherStop = 1u;
        c64StopCpu = 0u;
        c64AccessLog.count = 0u;
        break;
      }
      c64AccessLog.count = 0u;
    }
  }
  c64DriveWatch = 0u;
}

/* One step of the debug target (the loop's step, and the host's single step) */
static void c64DebugStep(void) {
  c64OtherStop = 0u;
  if (c64DriveLogShown) {
    c64DriveLogShown = 0u;
    c64DriveAccessLog.count = 0u;
  }
  if (c64DebugTarget != 0u) {
    c64StepDrive();
    return;
  }
  c64DriveWatch = c64Drive8Attached && (c64RunMask != 0u || c64RunAccessMask != 0u) ? 1u : 0u;
  c64StepC64();
  c64DriveWatch = 0u;
  c64RunSync();
}

/* Conditions read the debug target's registers and address space */
#define M6502_CONDITION_CPU (c64DebugTarget != 0u ? &c64Drive8.cpu : &c64Cpu)
#define COND_PEEK(address) \
  (c64DebugTarget != 0u ? drive1541Peek(&c64Drive8, (uint16_t)(address)) : (uint8_t)c64Peek(address))
#include "../../../../../m6502/wasm/m6502-condition.h"
#include "../../../../../z80/wasm/z80-condition.c"

/* ------------------------------------------------------------------------------------------------
 * The execution history and the access profile (COMMODORE_PLAN.md Phase 7f)
 * ---------------------------------------------------------------------------------------------- */

/* --- The history recorder: 65,536 records of the C64's CPU (4 MiB), read through the CPU's map; a position's
   --- phase is 1 inside an instruction (a run that ended mid-instruction: `c64ExecuteFrame`, `c64Run`) */
_Static_assert(sizeof(c64ReadMap) == 16u, "the read map is a history record's context");
#define M6502_HISTORY_CAPACITY 65536u
#define M6502_HISTORY_PEEK(address) ((uint8_t)c64Peek(address))
#define M6502_HISTORY_FRAME() (c64Vic.frames)
#define M6502_HISTORY_FRAME_TACT() ((uint32_t)c64Vic.line * c64Vic.cyclesPerLine + (uint32_t)c64Vic.cycle - 1u)
#define M6502_HISTORY_PHASE() ((c64Cpu.sync || c64Cpu.jammed) ? 0u : 1u)
/* The context: the CPU's read map, one byte per 4K page (`C64_MAP_*`): what each address read then
   (`src/common/history/contexts/c64Context.ts`) */
#define M6502_HISTORY_CONTEXT(kind, out16) __builtin_memcpy((out16), c64ReadMap, 16u)
#include "../../../../../m6502/wasm/m6502-history.c"

/*
 * --- The access profile: one physical space of every byte the CPU reaches - RAM $00000, BASIC $10000,
 * --- KERNAL $12000, the character ROM $14000, colour RAM $15000 (`src/common/profile/layouts/c64.ts`). The
 * --- I/O chips' registers are not memory: their accesses are not counted. Time in CPU cycles.
 */
#define C64_PROFILE_BASIC 0x10000
#define C64_PROFILE_KERNAL 0x12000
#define C64_PROFILE_CHAR 0x14000
#define C64_PROFILE_COLOR 0x15000
static inline int32_t c64ProfilePhysRead(uint32_t address) {
  if (address < 2u) return (int32_t)address;
  switch (c64ReadMap[address >> 12]) {
    case C64_MAP_RAM: return (int32_t)address;
    case C64_MAP_BASIC: return C64_PROFILE_BASIC + (int32_t)(address & 0x1FFFu);
    case C64_MAP_KERNAL: return C64_PROFILE_KERNAL + (int32_t)(address & 0x1FFFu);
    case C64_MAP_CHAR: return C64_PROFILE_CHAR + (int32_t)(address & 0x0FFFu);
    case C64_MAP_IO: return (address & 0x0C00u) == 0x0800u ? C64_PROFILE_COLOR + (int32_t)(address & 0x3FFu) : -1;
    default: return -1;
  }
}
static inline int32_t c64ProfilePhysWrite(uint32_t address) {
  const uint32_t page = address >> 12;
  if (c64ReadMap[page] == C64_MAP_IO) {
    return (address & 0x0C00u) == 0x0800u ? C64_PROFILE_COLOR + (int32_t)(address & 0x3FFu) : -1;
  }
  return c64WriteRam[page] || address < 2u ? (int32_t)address : -1;
}
#define Z80_PROFILE_FLAG_BYTES 0x15400u
#define Z80_PROFILE_POOL_PAGES 11u
#define Z80_PROFILE_PHYS_READ(address) c64ProfilePhysRead(address)
#define Z80_PROFILE_PHYS_WRITE(address) c64ProfilePhysWrite(address)
#define Z80_PROFILE_FRAME_TICKS() ((uint32_t)c64Cpu.cycles)
#define Z80_PROFILE_PC() (c64Cpu.pc)
#define Z80_PROFILE_SP() ((uint16_t)(0x0100u | c64Cpu.s))
#define Z80_PROFILE_INTERRUPT_DEPTH() (m6502InterruptDepth(&c64Cpu))
#define Z80_PROFILE_INT_IM2() 0u
/* A replay must not count (REVERSE_DEBUGGING_PLAN D10): the recorder verifies while it runs */
#define Z80_PROFILE_MUTED() (m6502HistoryHeader.verifyState != 0u)
/* The Z80's HALT and DMA/snooze time hooks have no 6502 counterpart */
#pragma clang diagnostic ignored "-Wunused-function"
#include "../../../../../z80/wasm/z80-profile.c"

/* --- Drive 8's code coverage (declared before `drive1541.c`): its access in a cycle, as `c64ProfileBefore` reads
   --- the C64's, and the instruction start once the cycle that fetched the opcode knows no interrupt replaced it */
static __attribute__((noinline)) void c64DriveCoverageAccess(const M6502 *c) {
  if (m6502HistoryHeader.verifyState != 0u) return;
  if (c->code) c64DriveCoverage[c->addr] |= (uint8_t)Z80_PF_C;
  else if (!c->dummy) c64DriveCoverage[c->addr] |= (uint8_t)(c->rw ? Z80_PF_R : Z80_PF_W);
}

static __attribute__((noinline)) void c64DriveCoverageCycle(const M6502 *c, uint8_t wasSync) {
  if (!wasSync || c->halted || m6502HistoryHeader.verifyState != 0u) return;
  if (c->brkFlags & (M6502_BRK_IRQ | M6502_BRK_NMI | M6502_BRK_RESET)) return;
  c64DriveCoverage[c->opStart] |= (uint8_t)Z80_PF_E;
}

/* Starts (clearing the flags) or stops drive 8's coverage */
void c64SetDriveCoverage(uint32_t on) {
  if (on && !c64DriveCoverageOn) {
    for (uint32_t i = 0; i < sizeof c64DriveCoverage; i++) c64DriveCoverage[i] = 0;
  }
  c64DriveCoverageOn = (uint8_t)(on != 0u);
}

/* The coverage flags, one byte per drive address */
uint32_t c64DriveCoveragePtr(void) { return (uint32_t)(uintptr_t)c64DriveCoverage; }
