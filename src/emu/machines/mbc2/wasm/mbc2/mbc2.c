/*
 * Z80-MBC2 - the full-machine WASM core.
 *
 * One translation unit: the machine state below, the parts it includes, the shared light model
 * (`common/wasm/indicators.c`) and the shared Z80 core (`src/emu/z80/wasm/z80.c`) wired to them through the `Z80_*` hook
 * macros. No heap; every buffer is a static array exposed through a pointer export. The hardware facts and their
 * sources are the research pack `dev/research/z80-mbc2/README.md` (cited RP §n). The core's model is `README.md` here.
 *
 * The board (Fabio Defabis, 2018): a Z80 at 4 or 8 MHz with 128K of RAM, no ROM and no I/O chip. An ATmega32A runs the
 * firmware IOS, which loads the first program and answers every I/O cycle while the Z80 waits. IOS is a device
 * here, not an emulated microcontroller (plan D4).
 *
 * Every name is prefixed `mbc2`: `z80.c` defines register macros (`A`, `F`, `HL`, ...).
 */
#include <stdint.h>

// -----------------------------------------------------------------------------
// Machine constants
// -----------------------------------------------------------------------------

/* The two speeds of the 16 MHz board (RP §3): 8 MHz, and 4 MHz, what a blank EEPROM gives */
#define MBC2_CLOCK_LOW 4000000u
#define MBC2_CLOCK_HIGH 8000000u
/* The frame: 20 ms of machine time. The board has no video, so this is Klive's unit only */
#define MBC2_FRAMES_PER_SECOND 50u

/* The four physical 32K banks (`mbc2-memory.c`) */
#define MBC2_STORE_SIZE 0x20000u

#if defined(__clang__) || defined(__GNUC__)
#define MBC2_NOINLINE __attribute__((noinline))
#else
#define MBC2_NOINLINE
#endif

// -----------------------------------------------------------------------------
// Machine state
// -----------------------------------------------------------------------------

static uint8_t mbc2Store[MBC2_STORE_SIZE];

/* The clock and the frame */
static uint32_t mbc2ClockFrequency = MBC2_CLOCK_LOW;
static uint32_t mbc2TargetClockFrequency = MBC2_CLOCK_LOW;
static uint32_t mbc2TactsInFrame = (MBC2_CLOCK_LOW + MBC2_FRAMES_PER_SECOND / 2u) / MBC2_FRAMES_PER_SECOND;

/* Frame accounting */
static uint32_t mbc2Frames;
static uint32_t mbc2FrameTacts;
static uint32_t mbc2TactsInCurrentFrame = (MBC2_CLOCK_LOW + MBC2_FRAMES_PER_SECOND / 2u) / MBC2_FRAMES_PER_SECOND;
static uint32_t mbc2ClockMultiplier = 1u;
static uint32_t mbc2TargetClockMultiplier = 1u;
static uint8_t mbc2FrameCompleted = 1u;

/* The instruction the debugger shows (`Z80Cpu.opStartAddress`) */
static uint16_t mbc2OpStartAddress;

/* Whether an instruction records its bus activity for the IDE (as the Southern Cross's core) */
static uint8_t mbc2CaptureBusEvents = 1u;
#define MBC2_CAPTURE_WINDOW 1024u

// -----------------------------------------------------------------------------
// The shared Z80 core, wired to the Z80-MBC2
// -----------------------------------------------------------------------------

static inline uint8_t mbc2PeekMemory(uint16_t address);
static inline void mbc2PokeMemory(uint16_t address, uint8_t value);
static uint8_t mbc2CpuReadPort(uint16_t address);
static void mbc2CpuWritePort(uint16_t address, uint8_t value);
static void MBC2_NOINLINE mbc2AdvanceTacts(uint32_t value);
static void mbc2InterruptAcknowledge(void);
static void mbc2ApplyClockSpeed(void);

#define Z80_EXTERNAL_BUS 1
#define Z80_CAPTURE_BUS_EVENTS() mbc2CaptureBusEvents
#define Z80_ACCESS_LOG_NOINLINE 1
#define Z80_MEMORY_PTR() mbc2Store
#define Z80_READ_MEMORY(address) mbc2PeekMemory((uint16_t)(address))
#define Z80_WRITE_MEMORY(address, value) mbc2PokeMemory((uint16_t)(address), (uint8_t)(value))
#define Z80_POKE_MEMORY(address, value) mbc2PokeMemory((uint16_t)(address), (uint8_t)(value))
#define Z80_READ_PORT(address) mbc2CpuReadPort((uint16_t)(address))
#define Z80_WRITE_PORT(address, value) mbc2CpuWritePort((uint16_t)(address), (uint8_t)(value))
#define Z80_INT_ACK() mbc2InterruptAcknowledge()
/* No wait states on memory; every I/O cycle waits for IOS (`mbc2-ios.c`). /NMI is tied to +5V: nothing raises it (RP §7) */
#define Z80_TACT_PLUS_N(value) mbc2AdvanceTacts((uint32_t)(value))
#include "../../../../z80/wasm/z80-history.h"
#include "../../../../z80/wasm/z80-profile.h"
#include "../../../../z80/wasm/z80.c"
#define Z80_EXPORT_PREFIX mbc2
#include "../../../../z80/wasm/z80-cpu-exports.c"

// -----------------------------------------------------------------------------
// Z80-MBC2 parts
// -----------------------------------------------------------------------------

/* The I/O log: every CPU port access while the IDE records, with the IOS operation as the device (plan G2) */
#define Z80_IO_LOG 1
#define Z80_IO_LOG_FRAME() mbc2Frames
#define Z80_IO_LOG_FRAME_TACT() mbc2FrameTacts
#define Z80_IO_LOG_PC() mbc2IoLogPc
static uint16_t mbc2IoLogPc;
#include "../../../../z80/wasm/z80-io-log.c"

#include "mbc2-memory.c"
#include "mbc2-lights.c"
#include "mbc2-serial.c"
#include "mbc2-options.c"
#include "mbc2-ios.c"
#include "mbc2-boot.c"

/*
 * Every CPU clock step: the tact counter, the serial line and the frame accounting. The longest single step is one
 * character at 600 baud (16.7 ms), shorter than a frame, so at most one frame ends in it (plan §3.3).
 */
static void MBC2_NOINLINE mbc2AdvanceTacts(uint32_t value) {
  cpu.tacts += value;
  mbc2FrameTacts += value;
  if (mbc2SerialBusy()) mbc2SerialAdvance(value);
  if (!mbc2CpuHeld) mbc2TickAdvance(value);
  if (mbc2FrameTacts >= mbc2TactsInCurrentFrame) {
    indEndFrame(mbc2TactsInCurrentFrame);
    mbc2Frames++;
    mbc2RtcEndFrame();
    mbc2FrameTacts -= mbc2TactsInCurrentFrame;
    mbc2FrameCompleted = 1u;
  }
}

// -----------------------------------------------------------------------------
// The frame loop
// -----------------------------------------------------------------------------

/* The clock setting, which IOS reads at its boot (RP §3): a RESET applies it. The frame stays 20 ms */
static void mbc2ApplyClockSpeed(void) {
  mbc2ClockFrequency = mbc2TargetClockFrequency;
  mbc2TactsInFrame = (mbc2ClockFrequency + MBC2_FRAMES_PER_SECOND / 2u) / MBC2_FRAMES_PER_SECOND;
}

static void mbc2BeginFrame(void) {
  if (mbc2ClockMultiplier != mbc2TargetClockMultiplier) {
    mbc2ClockMultiplier = mbc2TargetClockMultiplier;
  }
  mbc2TactsInCurrentFrame = mbc2TactsInFrame * mbc2ClockMultiplier;
  mbc2FrameCompleted = 0u;
}

/* The time one step takes while the Z80 is held in reset: short enough for the serial line */
#define MBC2_HELD_STEP 16u
static void mbc2HistoryHeld(void);

/*
 * One instruction: a new frame first if the last one completed, then the CPU cycles until the instruction is
 * complete. While IOS holds the Z80 in reset nothing executes, but time and the serial line go on. Returns
 * whether the frame completed.
 */
uint32_t mbc2ExecuteInstruction(void) {
  /* --- Nothing runs until the host has answered IOS's request for the card (`mbc2-disk.c`) */
  if (mbc2HostWaiting()) return mbc2FrameCompleted;
  if (mbc2FrameCompleted) {
    mbc2BeginFrame();
  }
  if (mbc2CaptureBusEvents) {
    z80ClearBusEvents();
    mbc2OpStartAddress = cpu.pc;
  }
  if (z80IoLogEnabled) mbc2IoLogPc = cpu.pc;
  if (mbc2CpuHeld) {
    if (z80HistoryHeader.enabled) mbc2HistoryHeld();
    mbc2AdvanceTacts(MBC2_HELD_STEP);
    mbc2BootStep();
    return mbc2FrameCompleted;
  }
  do {
    z80ExecuteCpuCycle();
  } while (cpu.prefix != PREFIX_NONE);
  if ((cpu.halted != 0u) != (indLitSet[0] & MBC2_LIGHT_HALT)) mbc2SetLights(MBC2_LIGHT_HALT, cpu.halted ? 1u : 0u);
  return mbc2FrameCompleted;
}

#define Z80_DEBUG_LOOP_PREFIX mbc2
#define Z80_DEBUG_LOOP_FRAME_COMPLETED mbc2FrameCompleted
/* A Z80 held in reset stands at 0000h and executes nothing: a breakpoint there is for the program */
#define Z80_DEBUG_LOOP_FLAGS(pc) (mbc2CpuHeld ? 0u : mbc2BreakpointFlags[pc])
/* A request for the card ends the run, for the host to answer */
#define Z80_DEBUG_LOOP_STOP() mbc2HostWaiting()
#include "../../../../z80/wasm/z80-debug-loop.c"

/* Runs until the current frame completes (a frame stopped midway is finished), or IOS asks the host for the card */
uint32_t mbc2ExecuteFrame(void) {
  do {
    /* --- A SERIAL TX that must wait for the buffer can end the frame from anywhere in it */
    mbc2CaptureBusEvents =
      mbc2TactsInCurrentFrame - mbc2FrameTacts <= MBC2_CAPTURE_WINDOW || mbc2TxFree() == 0u ? 1u : 0u;
    mbc2ExecuteInstruction();
    if (z80HistoryStopNow() != 0u) break;
  } while (!mbc2FrameCompleted && !mbc2HostWaiting());
  mbc2CaptureBusEvents = 1u;
  return 0u;
}

// -----------------------------------------------------------------------------
// Buffers
// -----------------------------------------------------------------------------

uint32_t mbc2MemoryPtr(void) { return (uint32_t)(uintptr_t)mbc2Store; }
uint32_t mbc2GetMemoryCapacity(void) { return MBC2_STORE_SIZE; }

// -----------------------------------------------------------------------------
// Lifecycle
// -----------------------------------------------------------------------------

/* What a RESET does after the CPU's own: IOS starts again and boots (RP §3, §8). RAM keeps its contents */
static void mbc2ResetBoard(uint8_t powerOn) {
  if (mbc2ClockFrequency != mbc2TargetClockFrequency) mbc2ApplyClockSpeed();
  mbc2ResetSerial(powerOn);
  mbc2ResetIos();
  mbc2SetLights(MBC2_LIGHT_HALT | MBC2_LIGHT_IO_OP | MBC2_LIGHT_USER | MBC2_LIGHT_SD, 0u);
  mbc2Boot();
}

/* The frame's timing starts again, for the IDE's resets */
static void mbc2RestartFrames(void) {
  mbc2Frames = 0u;
  mbc2FrameTacts = 0u;
  mbc2FrameCompleted = 1u;
  mbc2ClockMultiplier = mbc2TargetClockMultiplier;
}

/* The IDE's soft reset: the RESET button, with the frame's timing restarted */
void mbc2Reset(void) {
  z80SoftReset();
  mbc2RestartFrames();
  indLastTact = 0u;
  mbc2ResetBoard(0u);
  mbc2TactsInCurrentFrame = mbc2TactsInFrame * mbc2ClockMultiplier;
}

/* The RESET button (SW2) while the machine runs: the current frame goes on with its length */
void mbc2ResetLine(void) {
  z80SoftReset();
  mbc2ResetBoard(0u);
}

/* Power on: the RAM zero-filled for determinism (the real contents are random), every register reset, IOS boots */
void mbc2HardReset(void) {
  for (uint32_t i = 0u; i < MBC2_STORE_SIZE; i++) mbc2Store[i] = 0u;
  z80Reset();
  mbc2RestartFrames();
  indReset();
  mbc2ResetBoard(1u);
  mbc2TactsInCurrentFrame = mbc2TactsInFrame * mbc2ClockMultiplier;
}

// -----------------------------------------------------------------------------
// Timing
// -----------------------------------------------------------------------------

uint32_t mbc2GetBaseClockFrequency(void) { return mbc2ClockFrequency; }
uint32_t mbc2GetTactsInFrame(void) { return mbc2TactsInFrame; }
uint32_t mbc2GetTactsInCurrentFrame(void) { return mbc2TactsInCurrentFrame; }
uint32_t mbc2GetFrames(void) { return mbc2Frames; }
uint32_t mbc2GetFrameTacts(void) { return mbc2FrameTacts; }
uint32_t mbc2GetFrameCompleted(void) { return mbc2FrameCompleted; }
uint32_t mbc2GetTacts(void) { return cpu.tacts; }
void mbc2SetTacts(uint32_t value) { cpu.tacts = value; }
uint32_t mbc2GetClockMultiplier(void) { return mbc2ClockMultiplier; }
void mbc2SetTargetClockMultiplier(uint32_t value) { mbc2TargetClockMultiplier = value > 0u ? value : 1u; }
/* The clock in Hz, from the next RESET */
void mbc2SetClockFrequency(uint32_t hz) { mbc2TargetClockFrequency = hz >= 1000000u ? hz : 1000000u; }

// -----------------------------------------------------------------------------
// CPU
// -----------------------------------------------------------------------------

uint32_t mbc2GetCpuOpCode(void) { return cpu.opCode; }
uint32_t mbc2GetOpStartAddress(void) { return mbc2OpStartAddress; }

// -----------------------------------------------------------------------------
// Breakpoint conditions: the shared evaluator, reading memory through the map without side effects
// -----------------------------------------------------------------------------

#define COND_PEEK(address) ((uint32_t)mbc2PeekMemory((uint16_t)((address) & 0xffffu)))
#include "../../../../z80/wasm/z80-condition.c"

// -----------------------------------------------------------------------------
// Execution history: the shared recorder, with this machine's side-effect-free peek and its context:
//   0    the operation IOS holds (FFh: none)
//   1    the OS bank at 0000h-7FFFh
//   2    the interrupts: bits 0-1 enabled (Rx, Systick), 4-5 SYSIRQ's bits, 7 the line
//   3    the Systick's period in ms
//   4    the open disk in its Disk Set (FFh: none)
//   5-6  the track, 7 the sector
//   8    the disk error (ERRDISK)
// -----------------------------------------------------------------------------

static inline void mbc2HistoryContext(uint32_t kind, uint8_t *out) {
  (void)kind;
  out[0] = mbc2Opcode;
  out[1] = mbc2OsBank;
  out[2] = (uint8_t)(mbc2IrqEnabled | (mbc2IrqStatus << 4) | (cpu.sigInt ? 0x80u : 0u));
  out[3] = (uint8_t)mbc2TickPeriod;
  out[4] = mbc2FileOpen && mbc2File / MBC2_BOOT_FILE_BASE != 1u ? (uint8_t)(mbc2File % MBC2_DISKS_PER_SET) : 0xffu;
  out[5] = (uint8_t)mbc2Track;
  out[6] = (uint8_t)(mbc2Track >> 8);
  out[7] = (uint8_t)mbc2Sector;
  out[8] = mbc2DiskError;
  for (uint32_t i = 9u; i < 16u; i++) out[i] = 0u;
}

#define Z80_HISTORY_CAPACITY 65536u
#define Z80_HISTORY_PEEK(address) mbc2PeekMemory((uint16_t)((address) & 0xffffu))
#define Z80_HISTORY_CONTEXT(kind, out16) mbc2HistoryContext(kind, out16)
#define Z80_HISTORY_FRAME() mbc2Frames
#define Z80_HISTORY_FRAME_TACT() mbc2FrameTacts
#include "../../../../z80/wasm/z80-history.c"

/*
 * A step in reset is history too: a position counts records, and without one every key of the boot menu would share the
 * position of the RESET, so a replay would press them all at once. The steps join one record, as HALT's cycles do
 */
static void mbc2HistoryHeld(void) {
  Z80HistoryRecord *newest = z80HistoryNewest();
  if (newest && newest->kind == Z80_HISTORY_KIND_RESET && newest->repeat < Z80_HISTORY_MAX_REPEAT) {
    newest->repeat++;
    return;
  }
  Z80HistoryRecord *r = z80HistoryAppend(Z80_HISTORY_KIND_RESET);
  Z80_HISTORY_CONTEXT(Z80_HISTORY_KIND_RESET, r->context);
}

// -----------------------------------------------------------------------------
// The access profile: a byte's profile offset is its place in the store, so each bank has its own counts
// -----------------------------------------------------------------------------

#define Z80_PROFILE_FLAG_BYTES 0x20000u
#define Z80_PROFILE_POOL_PAGES 16u
#define Z80_PROFILE_PHYS_READ(address) ((int32_t)mbc2MapAddress((uint16_t)(address)))
#define Z80_PROFILE_PHYS_WRITE(address) ((int32_t)mbc2MapAddress((uint16_t)(address)))
#define Z80_PROFILE_FRAME_TICKS() cpu.tacts
#include "../../../../z80/wasm/z80-profile.c"
