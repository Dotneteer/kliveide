/*
 * Southern Cross Computer - the full-machine WASM core.
 *
 * One translation unit: the machine state below, the Southern Cross parts it includes, and the shared
 * Z80 core (`src/emu/z80/wasm/z80.c`) wired to them through the `Z80_*` hook macros. No heap; every
 * buffer is a static array exposed through a pointer export. The plan is
 * `dev/plans/SOUTHERN_CROSS_PLAN.md`; the hardware facts and their sources are the research pack
 * `dev/research/southern-cross/README.md` (cited RP §n). The core's hardware model is `README.md` here.
 *
 * The board (3.3, the 74C923 keyboard encoder): a Z80 at 4.000 MHz, 8K ROM, 8K RAM, two output latches
 * that multiplex six seven-segment digits, a polled keypad buffer and a speaker bit. It has no
 * interrupt source, no wait states and no video timing: the frame is 20 ms of machine time (D4).
 *
 * Every name is prefixed `sc`: `z80.c` defines register macros (`A`, `F`, `HL`, ...).
 */
#include <stdint.h>

// -----------------------------------------------------------------------------
// Machine constants
// -----------------------------------------------------------------------------

/* XTL1, 4.000 MHz, straight to CLK (RP §3) */
#define SC_CLOCK_FAST 4000000u
/*
 * SW1 on SLOW: an RC oscillator (P1 SPEED, RP §3) whose range is open question Q1. AN ASSUMPTION (plan D5):
 * one fixed 100 kHz, slow enough to see the multiplex as the user manual describes (UM p21).
 */
#define SC_CLOCK_SLOW 100000u

/* The frame: 20 ms of machine time (plan D4), 80,000 T at 4 MHz */
#define SC_FRAMES_PER_SECOND 50u

/* The memory map (RP §4) */
#define SC_ROM_SIZE 0x2000u
#define SC_RAM_START 0x2000u
#define SC_EMPTY_START 0x4000u
#define SC_MEMORY_SIZE 0x10000u

/* What a read sees where nothing drives the data bus (plan D9, open question Q2) */
#define SC_OPEN_BUS 0xffu
/* Serial RX (86h bit 7) with nothing on the header: the mark level (Q7) */
#define SC_SERIAL_RX_IDLE 0x80u

// -----------------------------------------------------------------------------
// Machine state
// -----------------------------------------------------------------------------

/* The 64K the CPU addresses: the ROM at 0000-1FFF (uploaded by the host), the RAM at 2000-3FFF */
static uint8_t scMemory[SC_MEMORY_SIZE];

/* The clock and the frame */
static uint32_t scClockFrequency = SC_CLOCK_FAST;
static uint32_t scTactsInFrame = SC_CLOCK_FAST / SC_FRAMES_PER_SECOND;

/* Frame accounting */
static uint32_t scFrames;
static uint32_t scFrameTacts;
static uint32_t scTactsInCurrentFrame = SC_CLOCK_FAST / SC_FRAMES_PER_SECOND;
static uint32_t scClockMultiplier = 1u;
static uint32_t scTargetClockMultiplier = 1u;
static uint8_t scFrameCompleted = 1u;

/* The instruction the debugger shows (`Z80Cpu.opStartAddress`) */
static uint16_t scOpStartAddress;

/*
 * Whether an instruction records its bus activity for the IDE, as on the HT-1080Z core: always in the
 * debugger's paths, and for the last `SC_CAPTURE_WINDOW` T-states of a fast frame.
 */
static uint8_t scCaptureBusEvents = 1u;
#define SC_CAPTURE_WINDOW 1024u

#if defined(__clang__) || defined(__GNUC__)
#define SC_NOINLINE __attribute__((noinline))
#else
#define SC_NOINLINE
#endif

// -----------------------------------------------------------------------------
// The shared Z80 core, wired to the Southern Cross
// -----------------------------------------------------------------------------

static uint8_t scCpuReadMemory(uint16_t address);
static void scCpuWriteMemory(uint16_t address, uint8_t value);
static void scPokeMemory(uint16_t address, uint8_t value);
static uint8_t scCpuReadPort(uint16_t address);
static void scCpuWritePort(uint16_t address, uint8_t value);
/* Not inlined: inlined into every opcode, per-tact work multiplies the code */
static void SC_NOINLINE scAdvanceTacts(uint32_t value);

#define Z80_EXTERNAL_BUS 1
#define Z80_CAPTURE_BUS_EVENTS() scCaptureBusEvents
#define Z80_ACCESS_LOG_NOINLINE 1
#define Z80_MEMORY_PTR() scMemory
#define Z80_READ_MEMORY(address) scCpuReadMemory((uint16_t)(address))
#define Z80_WRITE_MEMORY(address, value) scCpuWriteMemory((uint16_t)(address), (uint8_t)(value))
#define Z80_POKE_MEMORY(address, value) scPokeMemory((uint16_t)(address), (uint8_t)(value))
#define Z80_READ_PORT(address) scCpuReadPort((uint16_t)(address))
#define Z80_WRITE_PORT(address, value) scCpuWritePort((uint16_t)(address), (uint8_t)(value))
/* No wait states (RP §3): 3 T memory and 4 T port cycles */
#define Z80_TACT_PLUS_N(value) scAdvanceTacts((uint32_t)(value))
/* The execution-history recorder's hooks; the recorder and this machine's macros are at the end */
#include "../../../../z80/wasm/z80-history.h"
/* The access profile's hooks; the module and this machine's mapping are at the end */
#include "../../../../z80/wasm/z80-profile.h"
#include "../../../../z80/wasm/z80.c"
/* The CPU's registers and debugger state, exported as `scGetCpuAf` ... */
#define Z80_EXPORT_PREFIX sc
#include "../../../../z80/wasm/z80-cpu-exports.c"

// -----------------------------------------------------------------------------
// The parts' hooks into each other
// -----------------------------------------------------------------------------

/* The display: either latch changed (sc-display.c, below) */
static void scDisplayUpdate(void);
static inline void scOnLatchesChanged(void) { scDisplayUpdate(); }
/* The speaker: the scan latch was written (sc-audio.c) */
static void scOnScanLatchWritten(void);

// -----------------------------------------------------------------------------
// Southern Cross parts
// -----------------------------------------------------------------------------

/*
 * The light model (§3.2): 48 segments and the HALT LED. Full brightness is the monitor's own duty per
 * digit: 138 T of each 4,089 T idle loop counted from the source (RP §7), 3.4 %, and about 3.3 %
 * measured on the core (`test/sc-hw/display-model.test.ts`). The reference sits a little under that,
 * 3.2 %, so the monitor's digits read as fully lit. The persistence's time constant is one frame,
 * 20 ms, so k = 1 - exp(-1). All three are to be calibrated against the board (Q6).
 */
#define IND_EXPORT_PREFIX sc
#define IND_LIGHT_COUNT 49u
#define IND_DUTY_REF 0.032
#define IND_FLOOR 0.04
#define IND_PERSIST_K 0.6321205588285577
#include "../../../common/wasm/indicators.c"

/*
 * The I/O log (`src/emu/z80/wasm/z80-io-log.c`, plan §3.6): every CPU port access while the IDE's
 * I/O Log document records, with the device the board decodes (0-7 for 80h-87h, FFh for none)
 */
#define Z80_IO_LOG 1
#define Z80_IO_LOG_FRAME() scFrames
#define Z80_IO_LOG_FRAME_TACT() scFrameTacts
#define Z80_IO_LOG_PC() scIoLogPc
static uint16_t scIoLogPc;
#include "../../../../z80/wasm/z80-io-log.c"

#include "sc-keypad.c"
#include "sc-memory.c"
#include "sc-ports.c"
#include "sc-display.c"
#include "sc-audio.c"

static void scOnScanLatchWritten(void) { scSpeakerUpdate(scScanLatch); }

/* Every CPU clock step: the tact counter and the frame accounting */
static void SC_NOINLINE scAdvanceTacts(uint32_t value) {
  cpu.tacts += value;
  scFrameTacts += value;
  scAudioAdvance();
  /* --- The keypad's debounce, only while a DA change is under way */
  if (scKeyPhase != SC_KEY_IDLE) scAdvanceKeypad(value);
  if (scFrameTacts >= scTactsInCurrentFrame) {
    /* --- The lights of the frame that ended, up to its last T-state */
    indEndFrame(scTactsInCurrentFrame);
    scAudioEndFrame(scTactsInCurrentFrame);
    scFrames++;
    scFrameTacts -= scTactsInCurrentFrame;
    scFrameCompleted = 1u;
  }
}

// -----------------------------------------------------------------------------
// The frame loop
// -----------------------------------------------------------------------------

/* The SLOW/FAST switch (D5), applied at the next frame boundary: the frame stays 20 ms */
static uint8_t scSlowClock;
static uint8_t scTargetSlowClock;

static void scApplyClockSpeed(void) {
  scSlowClock = scTargetSlowClock;
  scClockFrequency = scSlowClock ? SC_CLOCK_SLOW : SC_CLOCK_FAST;
  scTactsInFrame = scClockFrequency / SC_FRAMES_PER_SECOND;
}

static void scBeginFrame(void) {
  if (scClockMultiplier != scTargetClockMultiplier) {
    scClockMultiplier = scTargetClockMultiplier;
  }
  if (scSlowClock != scTargetSlowClock) scApplyClockSpeed();
  scTactsInCurrentFrame = scTactsInFrame * scClockMultiplier;
  scFrameCompleted = 0u;
  scAudioNewFrame();
}

/*
 * One instruction: a new frame first if the last one completed, then the CPU cycles until the
 * instruction is complete. Nothing on the board drives INT or NMI (RP §8). Returns whether the frame
 * completed.
 */
uint32_t scExecuteInstruction(void) {
  if (scFrameCompleted) {
    scBeginFrame();
  }
  if (scCaptureBusEvents) {
    z80ClearBusEvents();
    scOpStartAddress = cpu.pc;
  }
  /* The instruction the I/O log names; volatile, so logging cannot change a replay */
  if (z80IoLogEnabled) scIoLogPc = cpu.pc;
  do {
    z80ExecuteCpuCycle();
  } while (cpu.prefix != PREFIX_NONE);
  scDisplayCheckHalt();
  return scFrameCompleted;
}

/* The debugger's breakpoint flags and in-core loop, `scExecuteUntilStop` (z80-debug-loop.c) */
#define Z80_DEBUG_LOOP_PREFIX sc
#define Z80_DEBUG_LOOP_FRAME_COMPLETED scFrameCompleted
#include "../../../../z80/wasm/z80-debug-loop.c"

/* Runs until the current frame completes (a frame stopped midway is finished) */
uint32_t scExecuteFrame(void) {
  do {
    scCaptureBusEvents = scTactsInCurrentFrame - scFrameTacts <= SC_CAPTURE_WINDOW ? 1u : 0u;
    scExecuteInstruction();
    /* A reverse-debugging stop target, checked on the frame's last instruction too */
    if (z80HistoryStopNow() != 0u) break;
  } while (!scFrameCompleted);
  scCaptureBusEvents = 1u;
  return 0u;
}

// -----------------------------------------------------------------------------
// Buffers
// -----------------------------------------------------------------------------

/* The ROM upload area is the start of the CPU's memory: 0000-1FFF */
uint32_t scRomPtr(void) { return (uint32_t)(uintptr_t)scMemory; }
uint32_t scGetRomCapacity(void) { return SC_ROM_SIZE; }
uint32_t scMemoryPtr(void) { return (uint32_t)(uintptr_t)scMemory; }
uint32_t scGetMemoryCapacity(void) { return SC_MEMORY_SIZE; }

// -----------------------------------------------------------------------------
// Lifecycle
// -----------------------------------------------------------------------------

static void scResetMachine(uint8_t powerOn) {
  scFrames = 0u;
  scFrameTacts = 0u;
  scFrameCompleted = 1u;
  scClockMultiplier = scTargetClockMultiplier;
  scTactsInCurrentFrame = scTactsInFrame * scClockMultiplier;
  if (scSlowClock != scTargetSlowClock) scApplyClockSpeed();
  scTactsInCurrentFrame = scTactsInFrame * scClockMultiplier;
  scResetPorts(powerOn);
  scResetKeypad(powerOn);
  scResetDisplay(powerOn);
  scAudioReset();
}

/*
 * The RESET key and the IDE's soft reset: the /RESET line (RP §5). The CPU restarts at 0000h, the scan
 * latch clears, the segment latch and the RAM keep their contents (plan D8).
 */
void scReset(void) {
  z80SoftReset();
  scResetMachine(0u);
}

/*
 * The RESET key (D8, RP §5): a pulse on /RESET while the machine runs. The CPU restarts at 0000h and the
 * scan latch clears; the segment latch, the RAM, the keypad encoder and the frame's timing go on. The key
 * is modelled as a pulse: holding it does not hold the CPU.
 */
void scResetLine(void) {
  z80SoftReset();
  scResetPorts(0u);
  scDisplayUpdate();
  scSpeakerUpdate(scScanLatch);
}

/*
 * Power on (plan D8): every CPU register reset, the RAM zero-filled for determinism (the real contents
 * are random) and both latches cleared. The ROM at 0000-1FFF stays.
 */
void scHardReset(void) {
  for (uint32_t i = SC_RAM_START; i < SC_MEMORY_SIZE; i++) scMemory[i] = 0u;
  z80Reset();
  scResetMachine(1u);
}

// -----------------------------------------------------------------------------
// Timing
// -----------------------------------------------------------------------------

uint32_t scGetBaseClockFrequency(void) { return scClockFrequency; }
uint32_t scGetTactsInFrame(void) { return scTactsInFrame; }
uint32_t scGetTactsInCurrentFrame(void) { return scTactsInCurrentFrame; }
uint32_t scGetFrames(void) { return scFrames; }
uint32_t scGetFrameTacts(void) { return scFrameTacts; }
uint32_t scGetFrameCompleted(void) { return scFrameCompleted; }
uint32_t scGetTacts(void) { return cpu.tacts; }
void scSetTacts(uint32_t value) { cpu.tacts = value; }
uint32_t scGetClockMultiplier(void) { return scClockMultiplier; }
void scSetTargetClockMultiplier(uint32_t value) { scTargetClockMultiplier = value > 0u ? value : 1u; }
/* SW1: 1 = SLOW, 0 = FAST, from the next frame (D5) */
void scSetSlowClock(uint32_t slow) { scTargetSlowClock = slow ? 1u : 0u; }
uint32_t scGetSlowClock(void) { return scSlowClock; }

// -----------------------------------------------------------------------------
// CPU
// -----------------------------------------------------------------------------

uint32_t scGetCpuOpCode(void) { return cpu.opCode; }
uint32_t scGetOpStartAddress(void) { return scOpStartAddress; }

// -----------------------------------------------------------------------------
// Breakpoint conditions: the shared evaluator, reading memory through the map without side effects
// -----------------------------------------------------------------------------

#define COND_PEEK(address) ((uint32_t)scPeekMemory((uint16_t)((address) & 0xffffu)))
#include "../../../../z80/wasm/z80-condition.c"

// -----------------------------------------------------------------------------
// Execution history: the shared recorder, with this machine's side-effect-free peek, its frame
// position in T-states and its context:
//   0    the segment latch (84h)
//   1    the scan latch (85h)
//   2    the keypad buffer (86h) as the CPU would read it
// -----------------------------------------------------------------------------

static inline void scHistoryContext(uint32_t kind, uint8_t *out) {
  (void)kind;
  out[0] = scSegmentLatch;
  out[1] = scScanLatch;
  out[2] = scReadKeyBuffer();
  for (uint32_t i = 3u; i < 16u; i++) out[i] = 0u;
}

#define Z80_HISTORY_CAPACITY 65536u
#define Z80_HISTORY_PEEK(address) scPeekMemory((uint16_t)((address) & 0xffffu))
#define Z80_HISTORY_CONTEXT(kind, out16) scHistoryContext(kind, out16)
#define Z80_HISTORY_FRAME() scFrames
#define Z80_HISTORY_FRAME_TACT() scFrameTacts
#include "../../../../z80/wasm/z80-history.c"

// -----------------------------------------------------------------------------
// The access profile: a byte's profile offset is its address. The ROM (0000-1FFF) and the RAM
// (2000-3FFF) are backed; the empty space is not, and a write to ROM reaches nothing.
// -----------------------------------------------------------------------------

static inline int32_t scProfilePhys(uint32_t address, uint32_t write) {
  const uint32_t a = address & 0xffffu;
  if (a < SC_RAM_START) return write != 0u ? -1 : (int32_t)a;
  if (a >= SC_EMPTY_START) return -1;
  return (int32_t)a;
}

#define Z80_PROFILE_FLAG_BYTES 0x10000u
#define Z80_PROFILE_POOL_PAGES 8u
#define Z80_PROFILE_PHYS_READ(address) scProfilePhys((uint32_t)(address), 0u)
#define Z80_PROFILE_PHYS_WRITE(address) scProfilePhys((uint32_t)(address), 1u)
#define Z80_PROFILE_FRAME_TICKS() cpu.tacts
#include "../../../../z80/wasm/z80-profile.c"
