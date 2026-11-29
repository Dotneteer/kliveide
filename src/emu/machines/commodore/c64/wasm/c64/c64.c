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
#include "../../../../../m6502/wasm/m6502.c"
#include "../../../common/wasm/cia6526.c"

static M6502 c64Cpu;
static Cia6526 c64Cia1;
static Cia6526 c64Cia2;

#include "c64-memory.c"
#include "vic2.c"

static Vic2 c64Vic;
static uint8_t c64Pixels[VIC2_MAX_LINE_PIXELS * VIC2_MAX_LINES];

#include "c64-input.c"

/* --- The SID is Phase 5's: its registers are kept, and reads give what an idle SID gives */
static uint8_t c64SidRegs[32];

/* --- The PAL clock (VIC-II §1.2): 17.734475 MHz / 18, for the 50 Hz power-line tick of the TODs */
#define C64_PAL_CPU_HZ 985249u
#define C64_MAINS_HZ 50u
static uint32_t c64TodAccumulator;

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
      if (reg == 0x19 || reg == 0x1A) return 0xFF; /* the paddles, none attached */
      if (reg == 0x1B || reg == 0x1C) return 0x00; /* oscillator 3, envelope 3 */
      return 0x00;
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
      c64UpdateCia2Pins();
      return cia6526Read(&c64Cia2, (uint8_t)address);
    default:
      return c64Vic.lastPhi1; /* I/O1 and I/O2 without a cartridge: the open bus (C64 §2.4) */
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
      c64SidRegs[address & 0x1F] = value;
      break;
    case 0x8:
    case 0x9:
    case 0xA:
    case 0xB:
      c64ColorRam[address & 0x3FF] = (uint8_t)(value & 0x0F);
      break;
    case 0xC:
      cia6526Write(&c64Cia1, (uint8_t)address, value);
      break;
    case 0xD:
      cia6526Write(&c64Cia2, (uint8_t)address, value);
      break;
    default:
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
    default: return c64Vic.lastPhi1; /* cartridge areas without a cartridge, Ultimax holes */
  }
}

static inline void c64CpuWrite(uint16_t address, uint8_t value) {
  const uint8_t page = (uint8_t)(address >> 12);
  if (c64ReadMap[page] == C64_MAP_IO) {
    c64IoWrite(address, value);
  } else if (c64WriteRam[page]) {
    c64Ram[address] = value;
  }
}

/* --- The debug run's bus record (volatile debugging state) */
static M6502AccessLog c64AccessLog;
static uint8_t c64Capture;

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

/* One master tick (C64.md §3) */
static inline void c64Cycle(void) {
  M6502 *c = &c64Cpu;
  vic2Phi1(&c64Vic);
  if (c64Vic.frameCompleted) c64FrameCompleted = 1;
  vic2Phi2(&c64Vic);
  c->rdy = c64Vic.ba;
  if (!(c->rdy && c->rw)) c64Serve(c);
  cia6526Tick(&c64Cia1);
  cia6526Tick(&c64Cia2);
  c64TodAccumulator += C64_MAINS_HZ;
  if (c64TodAccumulator >= C64_PAL_CPU_HZ) {
    c64TodAccumulator -= C64_PAL_CPU_HZ;
    cia6526TodTick(&c64Cia1);
    cia6526TodTick(&c64Cia2);
  }
  c->irq = (uint8_t)(c64Vic.irq || c64Cia1.irq);
  /* /NMI is the wired OR of CIA2 and RESTORE (C64 §4.3) */
  c->nmi = (uint8_t)(c64Cia2.irq || c64Restore);
  m6502Tick(c);
}

/* ------------------------------------------------------------------------------------------------
 * The machine's exports
 * ---------------------------------------------------------------------------------------------- */

uint8_t *c64RamPtr(void) { return c64Ram; }
uint8_t *c64BasicPtr(void) { return c64Basic; }
uint8_t *c64KernalPtr(void) { return c64Kernal; }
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

/* Power on: RAM pattern, chips reset, the CPU's reset sequence pending. The ROMs stay as uploaded. */
void c64Init(uint32_t chip) {
  c64Chip = (uint8_t)chip;
  c64InitRam();
  m6502Init(&c64Cpu, M6502_6510);
  /* The C64's ANE/LXA constants (CPU §6.3, CPU_6502_CORE.md) */
  c64Cpu.aneMagic = 0xEF;
  c64Cpu.lxaMagic = 0xEE;
  cia6526Reset(&c64Cia1);
  cia6526Reset(&c64Cia2);
  vic2Reset(&c64Vic, c64Chip, c64Pixels);
  for (int i = 0; i < 32; i++) c64SidRegs[i] = 0;
  c64ClearKeys();
  c64Restore = 0;
  c64TodAccumulator = 0;
  c64FrameCompleted = 0;
  c64Game = 1;
  c64Exrom = 1;
  c64RebuildMap();
  m6502Reset(&c64Cpu);
}

/* The RESET line: the CPU, the CIAs and the VIC restart; RAM keeps its contents */
void c64Reset(void) {
  cia6526Reset(&c64Cia1);
  cia6526Reset(&c64Cia2);
  vic2Reset(&c64Vic, c64Chip, c64Pixels);
  c64Cpu.portDdr = 0;
  c64Cpu.portData = 0;
  c64RebuildMap();
  m6502Reset(&c64Cpu);
}

/* Runs until the VIC starts the next frame (raster line 0, cycle 1) */
void c64ExecuteFrame(void) {
  c64FrameCompleted = 0;
  do {
    c64Cycle();
  } while (!c64FrameCompleted);
}

/* Runs `cycles` master ticks */
void c64Run(uint32_t cycles) {
  for (uint32_t i = 0; i < cycles; i++) c64Cycle();
}

/* One instruction: ticks until the next opcode fetch is pending (a jammed CPU: one tick) */
void c64ExecuteInstruction(void) {
  c64FrameCompleted = 0;
  c64AccessLog.count = 0;
  do {
    c64Cycle();
  } while (!c64Cpu.sync && !c64Cpu.jammed);
}

void c64SetRestore(uint32_t down) { c64Restore = (uint8_t)(down != 0); }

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
          if (reg == 0x0D) return (uint32_t)(cia->icr | (cia->irq ? 0x80 : 0));
          if (reg >= 0x08 && reg <= 0x0B) return cia->tod[reg - 8];
          Cia6526 copy = *cia;
          return cia6526Read(&copy, reg);
        }
        default:
          return c64IoRead((uint16_t)address);
      }
    default:
      return c64CpuRead((uint16_t)address);
  }
}

/* ------------------------------------------------------------------------------------------------
 * The debugger's side (CPU_NEUTRAL_DEBUGGING.md §2): the 6502's exports, the shared in-core debug loop
 * and the shared condition evaluator
 * ---------------------------------------------------------------------------------------------- */

#define M6502_EXPORT_PREFIX c64
#define M6502_EXPORT_CPU (&c64Cpu)
#define M6502_EXPORT_ACCESS_LOG (&c64AccessLog)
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

#define Z80_DEBUG_LOOP_PREFIX c64
#define Z80_DEBUG_LOOP_PC() (c64Cpu.pc)
#define Z80_DEBUG_LOOP_STEP() c64ExecuteInstruction()
#define Z80_DEBUG_LOOP_HISTORY_STOP_NOW() 0u
#define Z80_DEBUG_LOOP_FRAME_COMPLETED c64FrameCompleted
#define Z80_DEBUG_LOOP_ACCESS_HIT(accessMask) c64AccessHit(c64BreakpointFlags, accessMask)
#include "../../../../../z80/wasm/z80-debug-loop.c"

#define M6502_CONDITION_CPU (&c64Cpu)
#define COND_PEEK(address) ((uint8_t)c64Peek(address))
#include "../../../../../m6502/wasm/m6502-condition.h"
#include "../../../../../z80/wasm/z80-condition.c"
