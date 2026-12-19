/*
 * TEC-1 - the full-machine WASM core.
 *
 * One translation unit: the machine state below, the TEC-1 parts it includes, the trainers' shared modules
 * (`common/wasm/trainer/`: the 74C923, the latches' lights, the speaker) and the shared Z80 core
 * (`src/emu/z80/wasm/z80.c`) wired to them through the `Z80_*` hook macros. No heap; every buffer is a
 * static array exposed through a pointer export. The plan is `dev/plans/TEC1_PLAN.md`; the hardware facts and
 * their sources are the research pack `dev/research/tec-1/README.md` (cited RP §n). The core's hardware model
 * is `README.md` here.
 *
 * The board (Talking Electronics, 1983, and its revisions to the TEC-1F): a Z80 on an RC or crystal clock, a
 * 2K (or 4K, or 8K) monitor ROM, 2K (or 8K) of RAM, two output latches that multiplex six seven-segment
 * digits, a 74C923 keypad encoder whose DA raises NMI, and a speaker bit. No wait states, no video timing:
 * the frame is about 20 ms of machine time (D4).
 *
 * Every name is prefixed `tec1`: `z80.c` defines register macros (`A`, `F`, `HL`, ...).
 */
#include <stdint.h>

// -----------------------------------------------------------------------------
// Machine constants
// -----------------------------------------------------------------------------

/* The crystal module: 3.5795 MHz divided by two, 1,789,772.5 Hz, rounded to an integer (RP §3; D5) */
#define TEC1_CLOCK_CRYSTAL 1789773u
/* The frame: about 20 ms of machine time, a whole number of T-states (D4) */
#define TEC1_FRAMES_PER_SECOND 50u

/* The store: the ROM area 0000-1FFF and the RAM area 2000-3FFF (`tec1-memory.c`) */
#define TEC1_STORE_SIZE 0x4000u
#define TEC1_ROM_AREA_SIZE 0x2000u

#if defined(__clang__) || defined(__GNUC__)
#define TEC1_NOINLINE __attribute__((noinline))
#else
#define TEC1_NOINLINE
#endif

// -----------------------------------------------------------------------------
// Machine state
// -----------------------------------------------------------------------------

static uint8_t tec1Store[TEC1_STORE_SIZE];

/* The clock and the frame */
static uint32_t tec1ClockFrequency = TEC1_CLOCK_CRYSTAL;
static uint32_t tec1TargetClockFrequency = TEC1_CLOCK_CRYSTAL;
static uint32_t tec1TactsInFrame = (TEC1_CLOCK_CRYSTAL + TEC1_FRAMES_PER_SECOND / 2u) / TEC1_FRAMES_PER_SECOND;

/* Frame accounting */
static uint32_t tec1Frames;
static uint32_t tec1FrameTacts;
static uint32_t tec1TactsInCurrentFrame = (TEC1_CLOCK_CRYSTAL + TEC1_FRAMES_PER_SECOND / 2u) / TEC1_FRAMES_PER_SECOND;
static uint32_t tec1ClockMultiplier = 1u;
static uint32_t tec1TargetClockMultiplier = 1u;
static uint8_t tec1FrameCompleted = 1u;

/* The instruction the debugger shows (`Z80Cpu.opStartAddress`) */
static uint16_t tec1OpStartAddress;

/* Whether an instruction records its bus activity for the IDE (as the Southern Cross's core) */
static uint8_t tec1CaptureBusEvents = 1u;
#define TEC1_CAPTURE_WINDOW 1024u

/* The NMIs the keypad raised and the last one's place, for the I/O panel */
static uint32_t tec1NmiCount;
static uint32_t tec1LastNmiFrame;
static uint32_t tec1LastNmiTact;
static uint16_t tec1LastNmiPc;

// -----------------------------------------------------------------------------
// The shared Z80 core, wired to the TEC-1
// -----------------------------------------------------------------------------

static uint8_t tec1CpuReadMemory(uint16_t address);
static void tec1CpuWriteMemory(uint16_t address, uint8_t value);
static void tec1PokeMemory(uint16_t address, uint8_t value);
static uint8_t tec1CpuReadPort(uint16_t address);
static void tec1CpuWritePort(uint16_t address, uint8_t value);
static void TEC1_NOINLINE tec1AdvanceTacts(uint32_t value);
static void tec1OnNmiAccepted(void);

#define Z80_EXTERNAL_BUS 1
#define Z80_CAPTURE_BUS_EVENTS() tec1CaptureBusEvents
#define Z80_ACCESS_LOG_NOINLINE 1
#define Z80_MEMORY_PTR() tec1Store
#define Z80_READ_MEMORY(address) tec1CpuReadMemory((uint16_t)(address))
#define Z80_WRITE_MEMORY(address, value) tec1CpuWriteMemory((uint16_t)(address), (uint8_t)(value))
#define Z80_POKE_MEMORY(address, value) tec1PokeMemory((uint16_t)(address), (uint8_t)(value))
#define Z80_READ_PORT(address) tec1CpuReadPort((uint16_t)(address))
#define Z80_WRITE_PORT(address, value) tec1CpuWritePort((uint16_t)(address), (uint8_t)(value))
/* No wait states (RP §2) */
#define Z80_TACT_PLUS_N(value) tec1AdvanceTacts((uint32_t)(value))
/*
 * The NMI acknowledge: the Z80's NMI input is edge-triggered and the CPU keeps the edge until it takes it;
 * once taken, the next edge needs the next key (`tec1OnNmiAccepted`). The hook sits between the acknowledge's
 * two halves; the four T-states are unchanged.
 */
#define Z80_NMI_ACK_WAIT() tec1OnNmiAccepted()
#include "../../../../z80/wasm/z80-history.h"
#include "../../../../z80/wasm/z80-profile.h"
#include "../../../../z80/wasm/z80.c"
#define Z80_EXPORT_PREFIX tec1
#include "../../../../z80/wasm/z80-cpu-exports.c"

// -----------------------------------------------------------------------------
// The parts' hooks into each other
// -----------------------------------------------------------------------------

static void tec1DisplayUpdate(void);
static inline void tec1OnLatchesChanged(void) { tec1DisplayUpdate(); }
static void tec1OnDigitLatchWritten(void);

// -----------------------------------------------------------------------------
// TEC-1 parts
// -----------------------------------------------------------------------------

/*
 * The light model (§3.2): 48 segments, no other light. Full brightness is set a little under the lowest duty
 * a bundled monitor scans at: MON-1, 1A and 1B keep each digit lit 11.07 % of the time in their key loop, at
 * any clock (measured on the core). At 250 kHz a 5,000 T frame holds only 3.26 passes of 1,536 T, so a frame's
 * duty is 10.2 % to 13.6 %: 10 % keeps every clock steady (`display-model.test.ts`, `timing.test.ts`).
 */
#define IND_EXPORT_PREFIX tec1
#define IND_LIGHT_COUNT 48u
#define IND_DUTY_REF 0.10
#define IND_FLOOR 0.04
#define IND_PERSIST_K 0.6321205588285577
#include "../../../common/wasm/indicators.c"

/* The I/O log (D11): every CPU port access while the IDE records, with the decoded port as the device */
#define Z80_IO_LOG 1
#define Z80_IO_LOG_FRAME() tec1Frames
#define Z80_IO_LOG_FRAME_TACT() tec1FrameTacts
#define Z80_IO_LOG_PC() tec1IoLogPc
static uint16_t tec1IoLogPc;
#include "../../../../z80/wasm/z80-io-log.c"

#include "tec1-board.c"
#include "tec1-keypad.c"
#include "tec1-ports.c"
#include "tec1-memory.c"
#include "tec1-display.c"
#include "tec1-audio.c"

static void tec1OnDigitLatchWritten(void) { tec1SpeakerUpdate(tec1DigitLatch); }

/* Every CPU clock step: the tact counter and the frame accounting */
static void TEC1_NOINLINE tec1AdvanceTacts(uint32_t value) {
  cpu.tacts += value;
  tec1FrameTacts += value;
  spkAdvance();
  /* --- The keypad's debounce, only while a DA change is under way */
  if (kpdBusy()) kpdAdvance(value);
  if (tec1FrameTacts >= tec1TactsInCurrentFrame) {
    indEndFrame(tec1TactsInCurrentFrame);
    spkEndFrame(tec1TactsInCurrentFrame);
    tec1Frames++;
    tec1FrameTacts -= tec1TactsInCurrentFrame;
    tec1FrameCompleted = 1u;
  }
}

/* The CPU took the NMI: the edge is used up; the I/O panel and the I/O log hear of it */
static void tec1OnNmiAccepted(void) {
  cpu.sigNmi = 0u;
  tec1NmiCount++;
  tec1LastNmiFrame = tec1Frames;
  tec1LastNmiTact = tec1FrameTacts;
  tec1LastNmiPc = cpu.pc;
  z80IoLogRecord(0x0066u, (uint8_t)(kpdCode & 0x1fu), Z80_IO_LOG_EVENT_NMI, 0xffu);
}

// -----------------------------------------------------------------------------
// The frame loop
// -----------------------------------------------------------------------------

/* The clock setting (D5), applied at the next frame boundary: the frame stays about 20 ms */
static void tec1ApplyClockSpeed(void) {
  tec1ClockFrequency = tec1TargetClockFrequency;
  tec1TactsInFrame = (tec1ClockFrequency + TEC1_FRAMES_PER_SECOND / 2u) / TEC1_FRAMES_PER_SECOND;
}

static void tec1BeginFrame(void) {
  if (tec1ClockMultiplier != tec1TargetClockMultiplier) {
    tec1ClockMultiplier = tec1TargetClockMultiplier;
  }
  if (tec1ClockFrequency != tec1TargetClockFrequency) tec1ApplyClockSpeed();
  tec1TactsInCurrentFrame = tec1TactsInFrame * tec1ClockMultiplier;
  tec1FrameCompleted = 0u;
  spkNewFrame();
}

/*
 * One instruction: a new frame first if the last one completed, then the CPU cycles until the instruction is
 * complete (an NMI the keypad raised is taken at its end). Returns whether the frame completed.
 */
uint32_t tec1ExecuteInstruction(void) {
  if (tec1FrameCompleted) {
    tec1BeginFrame();
  }
  if (tec1CaptureBusEvents) {
    z80ClearBusEvents();
    tec1OpStartAddress = cpu.pc;
  }
  if (z80IoLogEnabled) tec1IoLogPc = cpu.pc;
  do {
    z80ExecuteCpuCycle();
  } while (cpu.prefix != PREFIX_NONE);
  return tec1FrameCompleted;
}

#define Z80_DEBUG_LOOP_PREFIX tec1
#define Z80_DEBUG_LOOP_FRAME_COMPLETED tec1FrameCompleted
#include "../../../../z80/wasm/z80-debug-loop.c"

/* Runs until the current frame completes (a frame stopped midway is finished) */
uint32_t tec1ExecuteFrame(void) {
  do {
    tec1CaptureBusEvents = tec1TactsInCurrentFrame - tec1FrameTacts <= TEC1_CAPTURE_WINDOW ? 1u : 0u;
    tec1ExecuteInstruction();
    if (z80HistoryStopNow() != 0u) break;
  } while (!tec1FrameCompleted);
  tec1CaptureBusEvents = 1u;
  return 0u;
}

// -----------------------------------------------------------------------------
// Buffers
// -----------------------------------------------------------------------------

/* The ROM upload area: the store's 0000-1FFF (the 2716 at 0000, the 2732 at 0000-0FFF, the utilities at 1800) */
uint32_t tec1RomPtr(void) { return (uint32_t)(uintptr_t)tec1Store; }
uint32_t tec1GetRomCapacity(void) { return TEC1_ROM_AREA_SIZE; }
uint32_t tec1MemoryPtr(void) { return (uint32_t)(uintptr_t)tec1Store; }
uint32_t tec1GetMemoryCapacity(void) { return TEC1_STORE_SIZE; }

// -----------------------------------------------------------------------------
// Lifecycle
// -----------------------------------------------------------------------------

static void tec1ResetMachine(uint8_t powerOn) {
  tec1Frames = 0u;
  tec1FrameTacts = 0u;
  tec1FrameCompleted = 1u;
  tec1ClockMultiplier = tec1TargetClockMultiplier;
  if (tec1ClockFrequency != tec1TargetClockFrequency) tec1ApplyClockSpeed();
  tec1TactsInCurrentFrame = tec1TactsInFrame * tec1ClockMultiplier;
  tec1MonSelect = tec1TargetMonSelect;
  tec1RebuildPages();
  tec1NmiCount = 0u;
  tec1LastNmiFrame = 0u;
  tec1LastNmiTact = 0u;
  tec1LastNmiPc = 0u;
  tec1ResetPorts(powerOn);
  kpdReset(powerOn);
  tec1ResetDisplay(powerOn);
  spkReset();
}

/* The IDE's soft reset: the /RESET line, with the frame's timing restarted */
void tec1Reset(void) {
  z80SoftReset();
  tec1ResetMachine(0u);
}

/*
 * The RESET key (plan §3.3): a pulse on /RESET while the machine runs. The CPU restarts at 0000h; the
 * latches (RP §5), the RAM, the encoder and the frame's timing go on. The MON SELECT switch takes effect.
 */
void tec1ResetLine(void) {
  z80SoftReset();
  tec1MonSelect = tec1TargetMonSelect;
  tec1RebuildPages();
}

/*
 * Power on: the board profile applied, every CPU register reset, the RAM zero-filled for determinism (the
 * real contents are random) and both latches cleared. The ROM area stays (the host uploads it).
 */
void tec1HardReset(void) {
  tec1ApplyBoard();
  for (uint32_t i = TEC1_ROM_AREA_SIZE; i < TEC1_STORE_SIZE; i++) tec1Store[i] = 0u;
  z80Reset();
  tec1ResetMachine(1u);
}

// -----------------------------------------------------------------------------
// Timing
// -----------------------------------------------------------------------------

uint32_t tec1GetBaseClockFrequency(void) { return tec1ClockFrequency; }
uint32_t tec1GetTactsInFrame(void) { return tec1TactsInFrame; }
uint32_t tec1GetTactsInCurrentFrame(void) { return tec1TactsInCurrentFrame; }
uint32_t tec1GetFrames(void) { return tec1Frames; }
uint32_t tec1GetFrameTacts(void) { return tec1FrameTacts; }
uint32_t tec1GetFrameCompleted(void) { return tec1FrameCompleted; }
uint32_t tec1GetTacts(void) { return cpu.tacts; }
void tec1SetTacts(uint32_t value) { cpu.tacts = value; }
uint32_t tec1GetClockMultiplier(void) { return tec1ClockMultiplier; }
void tec1SetTargetClockMultiplier(uint32_t value) { tec1TargetClockMultiplier = value > 0u ? value : 1u; }
/* The clock in Hz (D5), from the next frame */
void tec1SetClockFrequency(uint32_t hz) { tec1TargetClockFrequency = hz >= 10000u ? hz : 10000u; }

uint32_t tec1GetNmiCount(void) { return tec1NmiCount; }
uint32_t tec1GetLastNmiFrame(void) { return tec1LastNmiFrame; }
uint32_t tec1GetLastNmiTact(void) { return tec1LastNmiTact; }
uint32_t tec1GetLastNmiPc(void) { return tec1LastNmiPc; }
uint32_t tec1GetKeyDa(void) { return kpdDa; }

// -----------------------------------------------------------------------------
// CPU
// -----------------------------------------------------------------------------

uint32_t tec1GetCpuOpCode(void) { return cpu.opCode; }
uint32_t tec1GetOpStartAddress(void) { return tec1OpStartAddress; }

// -----------------------------------------------------------------------------
// Breakpoint conditions: the shared evaluator, reading memory through the map without side effects
// -----------------------------------------------------------------------------

#define COND_PEEK(address) ((uint32_t)tec1PeekMemory((uint16_t)((address) & 0xffffu)))
#include "../../../../z80/wasm/z80-condition.c"

// -----------------------------------------------------------------------------
// Execution history: the shared recorder, with this machine's side-effect-free peek and its context:
//   0    the digit latch (port 1)
//   1    the segment latch (port 2)
//   2    port 0 as the CPU would read it
// -----------------------------------------------------------------------------

static inline void tec1HistoryContext(uint32_t kind, uint8_t *out) {
  (void)kind;
  out[0] = tec1DigitLatch;
  out[1] = tec1SegmentLatch;
  out[2] = tec1ReadKeys();
  for (uint32_t i = 3u; i < 16u; i++) out[i] = 0u;
}

#define Z80_HISTORY_CAPACITY 65536u
#define Z80_HISTORY_PEEK(address) tec1PeekMemory((uint16_t)((address) & 0xffffu))
#define Z80_HISTORY_CONTEXT(kind, out16) tec1HistoryContext(kind, out16)
#define Z80_HISTORY_FRAME() tec1Frames
#define Z80_HISTORY_FRAME_TACT() tec1FrameTacts
#include "../../../../z80/wasm/z80-history.c"

// -----------------------------------------------------------------------------
// The access profile: a byte's profile offset is its CPU address with the 16K mirror folded (a mirrored byte
// is one byte); unmapped space is not backed, and a write to ROM reaches nothing.
// -----------------------------------------------------------------------------

static inline int32_t tec1ProfilePhys(uint32_t address, uint32_t write) {
  const uint16_t a = (uint16_t)(address & 0xffffu);
  if ((write ? tec1WritePages : tec1ReadPages)[a >> 11] < 0) return -1;
  return (int32_t)(tec1Mirror16k ? (a & 0x3fffu) : a);
}

#define Z80_PROFILE_FLAG_BYTES 0x10000u
#define Z80_PROFILE_POOL_PAGES 8u
#define Z80_PROFILE_PHYS_READ(address) tec1ProfilePhys((uint32_t)(address), 0u)
#define Z80_PROFILE_PHYS_WRITE(address) tec1ProfilePhys((uint32_t)(address), 1u)
#define Z80_PROFILE_FRAME_TICKS() cpu.tacts
#include "../../../../z80/wasm/z80-profile.c"
