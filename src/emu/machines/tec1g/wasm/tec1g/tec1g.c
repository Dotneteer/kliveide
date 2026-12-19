/*
 * TEC-1G - the full-machine WASM core.
 *
 * One translation unit: the machine state below, the TEC-1G parts it includes, the trainers' shared modules
 * (`common/wasm/trainer/`: the 74C923, the latches' lights, the speaker, the TEC-1 family's tables) and the shared
 * Z80 core (`src/emu/z80/wasm/z80.c`) wired to them through the `Z80_*` hook macros. No heap; every buffer is a
 * static array exposed through a pointer export. The plan is `dev/plans/TEC1G_PLAN.md`; the hardware facts and their
 * sources are the research pack `dev/research/tec-1g/README.md` (cited RP §n). The core's hardware model is
 * `README.md` here.
 *
 * The board (Mark Jelic and others, 2023-2025, schematic v1.22): a Z80 on a 4 MHz crystal or the TEC-1's RC clock, a
 * 2K-64K ROM in U7 seen through a 16K window and shadowed to 0000h after RESET, 32K of RAM with a write-protectable
 * upper bank, an expansion socket U9, the TEC-1's keypad, digits and speaker, a 20x4 HD44780 LCD, a matrix keyboard,
 * a system latch, and bit-banged serial. No wait states, no video timing: the frame is about 20 ms (D6).
 *
 * Every name is prefixed `tec1g`: `z80.c` defines register macros (`A`, `F`, `HL`, ...).
 */
#include <stdint.h>

#include "../../../common/wasm/trainer/tec1-family.h"

// -----------------------------------------------------------------------------
// Machine constants
// -----------------------------------------------------------------------------

/* FAST: X1, a 4 MHz oscillator module, undivided (RP §3; D5) */
#define TEC1G_CLOCK_FAST 4000000u
/* The frame: about 20 ms of machine time, a whole number of T-states (D6) */
#define TEC1G_FRAMES_PER_SECOND 50u

/* The store: the ROM chip (64K), the RAM (32K), U9 (32K) (`tec1g-memory.c`) */
#define TEC1G_STORE_SIZE 0x20000u
#define TEC1G_ROM_AREA_SIZE 0x10000u

#if defined(__clang__) || defined(__GNUC__)
#define TEC1G_NOINLINE __attribute__((noinline))
#else
#define TEC1G_NOINLINE
#endif

// -----------------------------------------------------------------------------
// Machine state
// -----------------------------------------------------------------------------

static uint8_t tec1gStore[TEC1G_STORE_SIZE];

/* The clock and the frame */
static uint32_t tec1gClockFrequency = TEC1G_CLOCK_FAST;
static uint32_t tec1gTargetClockFrequency = TEC1G_CLOCK_FAST;
static uint32_t tec1gTactsInFrame = (TEC1G_CLOCK_FAST + TEC1G_FRAMES_PER_SECOND / 2u) / TEC1G_FRAMES_PER_SECOND;

/* Frame accounting */
static uint32_t tec1gFrames;
static uint32_t tec1gFrameTacts;
static uint32_t tec1gTactsInCurrentFrame = (TEC1G_CLOCK_FAST + TEC1G_FRAMES_PER_SECOND / 2u) / TEC1G_FRAMES_PER_SECOND;
static uint32_t tec1gClockMultiplier = 1u;
static uint32_t tec1gTargetClockMultiplier = 1u;
static uint8_t tec1gFrameCompleted = 1u;

/* The instruction the debugger shows (`Z80Cpu.opStartAddress`) */
static uint16_t tec1gOpStartAddress;

/* Whether an instruction records its bus activity for the IDE */
static uint8_t tec1gCaptureBusEvents = 1u;
#define TEC1G_CAPTURE_WINDOW 1024u

/* The NMIs taken and the last one's place, for the I/O panel */
static uint32_t tec1gNmiCount;
static uint32_t tec1gLastNmiFrame;
static uint32_t tec1gLastNmiTact;
static uint16_t tec1gLastNmiPc;
/* Whether the CPU was halted after the last instruction: JP1 on HALT raises NMI on entering HALT */
static uint8_t tec1gWasHalted;

// -----------------------------------------------------------------------------
// The shared Z80 core, wired to the TEC-1G
// -----------------------------------------------------------------------------

static uint8_t tec1gCpuReadMemory(uint16_t address);
static void tec1gCpuWriteMemory(uint16_t address, uint8_t value);
static void tec1gPokeMemory(uint16_t address, uint8_t value);
static uint8_t tec1gCpuReadPort(uint16_t address);
uint32_t tec1gPeekSystemInput(void);
static void tec1gCpuWritePort(uint16_t address, uint8_t value);
static void TEC1G_NOINLINE tec1gAdvanceTacts(uint32_t value);
static void tec1gOnNmiAccepted(void);

#define Z80_EXTERNAL_BUS 1
#define Z80_CAPTURE_BUS_EVENTS() tec1gCaptureBusEvents
#define Z80_ACCESS_LOG_NOINLINE 1
#define Z80_MEMORY_PTR() tec1gStore
#define Z80_READ_MEMORY(address) tec1gCpuReadMemory((uint16_t)(address))
#define Z80_WRITE_MEMORY(address, value) tec1gCpuWriteMemory((uint16_t)(address), (uint8_t)(value))
#define Z80_POKE_MEMORY(address, value) tec1gPokeMemory((uint16_t)(address), (uint8_t)(value))
#define Z80_READ_PORT(address) tec1gCpuReadPort((uint16_t)(address))
#define Z80_WRITE_PORT(address, value) tec1gCpuWritePort((uint16_t)(address), (uint8_t)(value))
/* No wait states: /WAIT is pulled up and reaches only the expansion connectors (RP §3) */
#define Z80_TACT_PLUS_N(value) tec1gAdvanceTacts((uint32_t)(value))
/* The NMI acknowledge: the edge is used up (`tec1gOnNmiAccepted`); the four T-states are unchanged */
#define Z80_NMI_ACK_WAIT() tec1gOnNmiAccepted()
#include "../../../../z80/wasm/z80-history.h"
#include "../../../../z80/wasm/z80-profile.h"
#include "../../../../z80/wasm/z80.c"
#define Z80_EXPORT_PREFIX tec1g
#include "../../../../z80/wasm/z80-cpu-exports.c"

// -----------------------------------------------------------------------------
// The parts' hooks into each other
// -----------------------------------------------------------------------------

static void tec1gDisplayUpdate(void);
static inline void tec1gSpeakerUpdate(uint8_t digitLatch);
static inline void tec1gOnSystemLatchChanged(void) { tec1gDisplayUpdate(); }

/* The LCD (`tec1g-lcd.c`) */
static inline uint8_t tec1gLcdRead(uint8_t rs);
static inline void tec1gLcdWrite(uint8_t rs, uint8_t value);
static inline uint8_t tec1gLcdPeekStatus(void);

/* The matrix keyboard and joystick (`tec1g-matrix.c`) */
static uint8_t tec1gMatrixRead(uint8_t rows);

/* The serial line (`tec1g-serial.c`) */
static inline uint8_t tec1gSerialRxLevel(void);
static inline void tec1gSerialTxChanged(uint8_t level);

/*
 * A free-running T-state counter for the parts that time themselves (the LCD's busy flag, the serial line): advanced
 * with every CPU step, never set by the host, unlike `cpu.tacts`
 */
static uint32_t tec1gMonoTacts;

/* The expansion cards (`tec1g-cards.c`) */
static uint8_t tec1gCardsRead(uint16_t address, uint8_t device, uint8_t *value);
static void tec1gCardsWrite(uint16_t address, uint8_t device, uint8_t value);
static void tec1gCardsReset(void);
static void tec1gCardsEndFrame(void);
static uint8_t tec1gCardsHostWaiting(void);
static void tec1gCardsPowerOn(void);

// -----------------------------------------------------------------------------
// TEC-1G parts
// -----------------------------------------------------------------------------

/*
 * The light model (§3.2 of the TEC-1 plan): 64 lights (`tec1g-display.c`). Full brightness at a duty a little under
 * the lowest a bundled monitor scans at; MON-1B's is the TEC-1's 11.07 %, so the TEC-1's 10 % (measured again for MON3
 * in milestone d).
 */
#define IND_EXPORT_PREFIX tec1g
#define IND_LIGHT_COUNT 64u
#define IND_DUTY_REF 0.10
#define IND_FLOOR 0.04
#define IND_PERSIST_K 0.6321205588285577
#include "../../../common/wasm/indicators.c"

/* The I/O log: every CPU port access while the IDE records, with the decoded device (`tec1g-ports.c`) */
#define Z80_IO_LOG 1
#define Z80_IO_LOG_FRAME() tec1gFrames
#define Z80_IO_LOG_FRAME_TACT() tec1gFrameTacts
#define Z80_IO_LOG_PC() tec1gIoLogPc
static uint16_t tec1gIoLogPc;
#include "../../../../z80/wasm/z80-io-log.c"

#include "tec1g-board.c"
#include "tec1g-keypad.c"
#include "tec1g-memory.c"
#include "tec1g-ports.c"
#include "tec1g-display.c"
#include "tec1g-audio.c"
#include "tec1g-lcd.c"
#include "tec1g-matrix.c"
#include "tec1g-serial.c"
#include "tec1g-cards.c"

/* Every CPU clock step: the tact counter and the frame accounting */
static void TEC1G_NOINLINE tec1gAdvanceTacts(uint32_t value) {
  cpu.tacts += value;
  tec1gMonoTacts += value;
  tec1gFrameTacts += value;
  spkAdvance();
  if (kpdBusy()) kpdAdvance(value);
  if (tec1gFrameTacts >= tec1gTactsInCurrentFrame) {
    bbsTxAdvance(tec1gMonoTacts);
    indEndFrame(tec1gTactsInCurrentFrame);
    spkEndFrame(tec1gTactsInCurrentFrame);
    tec1gCardsEndFrame();
    tec1gFrames++;
    tec1gFrameTacts -= tec1gTactsInCurrentFrame;
    tec1gFrameCompleted = 1u;
  }
}

/* The CPU took the NMI: the edge is used up; the I/O panel and the I/O log hear of it */
static void tec1gOnNmiAccepted(void) {
  cpu.sigNmi = 0u;
  tec1gNmiCount++;
  tec1gLastNmiFrame = tec1gFrames;
  tec1gLastNmiTact = tec1gFrameTacts;
  tec1gLastNmiPc = cpu.pc;
  z80IoLogRecord(0x0066u, (uint8_t)(kpdCode & 0x1fu), Z80_IO_LOG_EVENT_NMI, 0xffu);
}

/* After every instruction: the HALT LED, and JP1 on HALT raising NMI as the CPU enters HALT (RP §8) */
static inline void tec1gAfterInstruction(void) {
  tec1gDisplayCheckHalt();
  if (cpu.halted && !tec1gWasHalted && tec1gNmiSource == TEC1G_NMI_HALT) cpu.sigNmi = 1u;
  tec1gWasHalted = cpu.halted;
}

// -----------------------------------------------------------------------------
// The frame loop
// -----------------------------------------------------------------------------

/* The clock setting (D5), applied at the next frame boundary: the frame stays about 20 ms */
static void tec1gApplyClockSpeed(void) {
  tec1gClockFrequency = tec1gTargetClockFrequency;
  tec1gTactsInFrame = (tec1gClockFrequency + TEC1G_FRAMES_PER_SECOND / 2u) / TEC1G_FRAMES_PER_SECOND;
}

static void tec1gBeginFrame(void) {
  if (tec1gClockMultiplier != tec1gTargetClockMultiplier) tec1gClockMultiplier = tec1gTargetClockMultiplier;
  if (tec1gClockFrequency != tec1gTargetClockFrequency) tec1gApplyClockSpeed();
  tec1gTactsInCurrentFrame = tec1gTactsInFrame * tec1gClockMultiplier;
  tec1gFrameCompleted = 0u;
  spkNewFrame();
}

/* One instruction (a new frame first if the last one completed); returns whether the frame completed */
uint32_t tec1gExecuteInstruction(void) {
  if (tec1gFrameCompleted) tec1gBeginFrame();
  if (tec1gCaptureBusEvents) {
    z80ClearBusEvents();
    tec1gOpStartAddress = cpu.pc;
  }
  if (z80IoLogEnabled) tec1gIoLogPc = cpu.pc;
  do {
    z80ExecuteCpuCycle();
  } while (cpu.prefix != PREFIX_NONE);
  tec1gAfterInstruction();
  return tec1gFrameCompleted;
}

#define Z80_DEBUG_LOOP_PREFIX tec1g
#define Z80_DEBUG_LOOP_FRAME_COMPLETED tec1gFrameCompleted
/* A card waiting for the host (an SD sector) ends the in-core loop, as the frame */
#define Z80_DEBUG_LOOP_STOP() tec1gCardsHostWaiting()
#include "../../../../z80/wasm/z80-debug-loop.c"

/* Runs until the current frame completes (a frame stopped midway is finished) */
uint32_t tec1gExecuteFrame(void) {
  do {
    tec1gCaptureBusEvents = tec1gTactsInCurrentFrame - tec1gFrameTacts <= TEC1G_CAPTURE_WINDOW ? 1u : 0u;
    tec1gExecuteInstruction();
    if (z80HistoryStopNow() != 0u) break;
  } while (!tec1gFrameCompleted && !tec1gCardsHostWaiting());
  tec1gCaptureBusEvents = 1u;
  return 0u;
}

// -----------------------------------------------------------------------------
// Buffers
// -----------------------------------------------------------------------------

/* The ROM upload area: the chip at the store's 00000 (up to 64K); U9's image at `tec1gU9Ptr` */
uint32_t tec1gRomPtr(void) { return (uint32_t)(uintptr_t)tec1gStore; }
uint32_t tec1gGetRomCapacity(void) { return TEC1G_ROM_AREA_SIZE; }
uint32_t tec1gU9Ptr(void) { return (uint32_t)(uintptr_t)(tec1gStore + TEC1G_STORE_U9); }
uint32_t tec1gMemoryPtr(void) { return (uint32_t)(uintptr_t)tec1gStore; }
uint32_t tec1gGetMemoryCapacity(void) { return TEC1G_STORE_SIZE; }

// -----------------------------------------------------------------------------
// Lifecycle
// -----------------------------------------------------------------------------

/*
 * What RESET does on the 1G (RP §5.2; FD L59-61): the CPU restarts at 0000h, and U5D clears the system latch (the
 * shadow comes back, PROTECT and EXPAND go off) and both display latches. RAM, the encoder and the LCD keep their
 * state. SW3 and SW4 take effect (D9).
 */
static void tec1gResetBoardLatches(void) {
  tec1gApplySwitches();
  tec1gResetPorts();
  tec1gCardsReset();
  /* TX is the digit latch's bit 6: cleared with it, so the line is low (a break) until software raises it */
  bbsTxForce(0u);
  tec1gSetSystemLatch(0u);
  spkSet(0u);
}

static void tec1gResetMachine(uint8_t powerOn) {
  tec1gFrames = 0u;
  tec1gFrameTacts = 0u;
  tec1gFrameCompleted = 1u;
  tec1gClockMultiplier = tec1gTargetClockMultiplier;
  if (tec1gClockFrequency != tec1gTargetClockFrequency) tec1gApplyClockSpeed();
  tec1gTactsInCurrentFrame = tec1gTactsInFrame * tec1gClockMultiplier;
  tec1gNmiCount = 0u;
  tec1gLastNmiFrame = 0u;
  tec1gLastNmiTact = 0u;
  tec1gLastNmiPc = 0u;
  tec1gWasHalted = 0u;
  if (powerOn) tec1gFnDown = 0u;
  kpdReset(powerOn);
  spkReset();
  tec1gResetBoardLatches();
  tec1gResetDisplay(powerOn);
}

/* The IDE's soft reset: the /RESET line, with the frame's timing restarted */
void tec1gReset(void) {
  z80SoftReset();
  tec1gResetMachine(0u);
}

/* The RESET key: a pulse on /RESET while the machine runs; the frame's timing goes on */
void tec1gResetLine(void) {
  z80SoftReset();
  tec1gWasHalted = 0u;
  tec1gResetBoardLatches();
}

/*
 * Power on: the board applied, every CPU register reset, the RAM and an empty U9's space zero-filled for determinism
 * (the real contents are random). The ROM chip and a U9 ROM stay (the host uploads them).
 */
void tec1gHardReset(void) {
  tec1gApplyBoard();
  for (uint32_t i = TEC1G_STORE_RAM; i < TEC1G_STORE_U9; i++) tec1gStore[i] = 0u;
  if (tec1gU9 != TEC1G_U9_ROM) {
    for (uint32_t i = TEC1G_STORE_U9; i < TEC1G_STORE_SIZE; i++) tec1gStore[i] = 0u;
  }
  z80Reset();
  tec1gFnDown = 0u;
  tec1gResetMatrix();
  bbsReset();
  hdPowerOn();
  tec1gCardsPowerOn();
  tec1gResetMachine(1u);
}

// -----------------------------------------------------------------------------
// Timing
// -----------------------------------------------------------------------------

uint32_t tec1gGetBaseClockFrequency(void) { return tec1gClockFrequency; }
uint32_t tec1gGetTactsInFrame(void) { return tec1gTactsInFrame; }
uint32_t tec1gGetTactsInCurrentFrame(void) { return tec1gTactsInCurrentFrame; }
uint32_t tec1gGetFrames(void) { return tec1gFrames; }
uint32_t tec1gGetFrameTacts(void) { return tec1gFrameTacts; }
uint32_t tec1gGetFrameCompleted(void) { return tec1gFrameCompleted; }
uint32_t tec1gGetTacts(void) { return cpu.tacts; }
void tec1gSetTacts(uint32_t value) { cpu.tacts = value; }
uint32_t tec1gGetClockMultiplier(void) { return tec1gClockMultiplier; }
void tec1gSetTargetClockMultiplier(uint32_t value) { tec1gTargetClockMultiplier = value > 0u ? value : 1u; }
/* The clock in Hz (D5), from the next frame */
void tec1gSetClockFrequency(uint32_t hz) { tec1gTargetClockFrequency = hz >= 10000u ? hz : 10000u; }

uint32_t tec1gGetNmiCount(void) { return tec1gNmiCount; }
uint32_t tec1gGetLastNmiFrame(void) { return tec1gLastNmiFrame; }
uint32_t tec1gGetLastNmiTact(void) { return tec1gLastNmiTact; }
uint32_t tec1gGetLastNmiPc(void) { return tec1gLastNmiPc; }
uint32_t tec1gGetKeyDa(void) { return kpdDa; }

// -----------------------------------------------------------------------------
// CPU
// -----------------------------------------------------------------------------

uint32_t tec1gGetCpuOpCode(void) { return cpu.opCode; }
uint32_t tec1gGetOpStartAddress(void) { return tec1gOpStartAddress; }

// -----------------------------------------------------------------------------
// Breakpoint conditions: the shared evaluator, reading memory through the map without side effects
// -----------------------------------------------------------------------------

#define COND_PEEK(address) ((uint32_t)tec1gPeekMemory((uint16_t)((address) & 0xffffu)))
#include "../../../../z80/wasm/z80-condition.c"

// -----------------------------------------------------------------------------
// Execution history: the shared recorder, with this machine's side-effect-free peek and its context
// (`src/common/history/contexts/tec1gContext.ts`):
//   0    the digit latch (port 01h)
//   1    the segment latch (port 02h)
//   2    port 00h as the CPU would read it
//   3    the system latch (port FFh)
//   4    port 03h as the CPU would read it
//   5    the LCD's address counter
// -----------------------------------------------------------------------------

static inline void tec1gHistoryContext(uint32_t kind, uint8_t *out) {
  (void)kind;
  out[0] = tec1gDigitLatch;
  out[1] = tec1gSegmentLatch;
  out[2] = tec1gReadKeys();
  out[3] = tec1gSystemLatch;
  /* Peeked: reading RX through the line would start a queued byte, so recording history would change the run */
  out[4] = (uint8_t)tec1gPeekSystemInput();
  out[5] = tec1gLcdPeekStatus() & 0x7fu;
  out[6] = (uint8_t)tec1gU9;
  /* The ROM chip's 16K quarter the CPU sees at C000h (SW3/SW4 at the last RESET, and the chip's size) */
  out[7] = (uint8_t)(tec1gGetReadOffset(0xc000u) >> 14);
  for (uint32_t i = 8u; i < 16u; i++) out[i] = 0u;
}

#define Z80_HISTORY_CAPACITY 65536u
#define Z80_HISTORY_PEEK(address) tec1gPeekMemory((uint16_t)((address) & 0xffffu))
#define Z80_HISTORY_CONTEXT(kind, out16) tec1gHistoryContext(kind, out16)
#define Z80_HISTORY_FRAME() tec1gFrames
#define Z80_HISTORY_FRAME_TACT() tec1gFrameTacts
#include "../../../../z80/wasm/z80-history.c"

// -----------------------------------------------------------------------------
// The access profile: a byte's profile offset is its place in the store (the chip 00000-0FFFF, the RAM 10000-17FFF,
// U9 18000-1FFFF), so a shadowed ROM byte and the same byte at C000h are one byte; unmapped space is not backed.
// -----------------------------------------------------------------------------

static inline int32_t tec1gProfilePhys(uint32_t address, uint32_t write) {
  const uint16_t a = (uint16_t)(address & 0xffffu);
  const int32_t base = (write ? tec1gWritePages : tec1gReadPages)[a >> 11];
  return base < 0 ? -1 : base + (int32_t)(a & 0x07ffu);
}

#define Z80_PROFILE_FLAG_BYTES TEC1G_STORE_SIZE
#define Z80_PROFILE_POOL_PAGES 8u
#define Z80_PROFILE_PHYS_READ(address) tec1gProfilePhys((uint32_t)(address), 0u)
#define Z80_PROFILE_PHYS_WRITE(address) tec1gProfilePhys((uint32_t)(address), 1u)
#define Z80_PROFILE_FRAME_TICKS() cpu.tacts
#include "../../../../z80/wasm/z80-profile.c"
