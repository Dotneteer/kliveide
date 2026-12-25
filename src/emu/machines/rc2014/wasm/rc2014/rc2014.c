/*
 * RC2014 - the full-machine WASM core.
 *
 * One translation unit: the machine state below, the parts it includes, the shared chips (`common/wasm/`) and the shared
 * Z80 core (`src/emu/z80/wasm/z80.c`) wired to them through the `Z80_*` hook macros. No heap; every buffer is a static
 * array exposed through a pointer export. The hardware facts and their sources are the research pack
 * `dev/research/rc2014/README.md` (cited RP §n). The core's model is `README.md` here.
 *
 * The kit (Spencer Owen, 2014 on): a backplane, a Z80 at 7.3728 MHz, and cards for memory and I/O. A model is a set of
 * cards (`rc2014-config.c`).
 *
 * Every name is prefixed `rc2014`: `z80.c` defines register macros (`A`, `F`, `HL`, ...).
 */
#include <stdint.h>

// -----------------------------------------------------------------------------
// Machine constants
// -----------------------------------------------------------------------------

/* One crystal clocks the CPU and the serial chip (RP §3); the Pro's clock module divides it, 0.3072 MHz at least */
#define RC2014_CLOCK 7372800u
#define RC2014_CLOCK_LOWEST 307200u
/* The frame: 20 ms of machine time. The kit has no video, so this is Klive's unit only. Every clock gives whole T-states */
#define RC2014_TACTS_IN_FRAME (rc2014Clock / 50u)

/* The store (`rc2014-memory.c`): room for the largest memory module, 512K of ROM and 512K of RAM (RP §6) */
#define RC2014_ROM_SIZE 0x80000u
#define RC2014_RAM_BASE RC2014_ROM_SIZE
#define RC2014_STORE_SIZE 0x100000u

#if defined(__clang__) || defined(__GNUC__)
#define RC2014_NOINLINE __attribute__((noinline))
#else
#define RC2014_NOINLINE
#endif

// -----------------------------------------------------------------------------
// Machine state
// -----------------------------------------------------------------------------

static uint8_t rc2014Store[RC2014_STORE_SIZE];

/* The clock module's setting, from the next power-on */
static uint32_t rc2014Clock = RC2014_CLOCK;

/* Frame accounting */
static uint32_t rc2014Frames;
static uint32_t rc2014FrameTacts;
static uint32_t rc2014TactsInCurrentFrame = RC2014_CLOCK / 50u;
static uint32_t rc2014ClockMultiplier = 1u;
static uint32_t rc2014TargetClockMultiplier = 1u;
static uint8_t rc2014FrameCompleted = 1u;

/* The instruction the debugger shows (`Z80Cpu.opStartAddress`) */
static uint16_t rc2014OpStartAddress;

/* Whether an instruction records its bus activity for the IDE (as the Southern Cross's core) */
static uint8_t rc2014CaptureBusEvents = 1u;
#define RC2014_CAPTURE_WINDOW 1024u

// -----------------------------------------------------------------------------
// The shared Z80 core, wired to the RC2014
// -----------------------------------------------------------------------------

static inline uint8_t rc2014PeekMemory(uint16_t address);
static inline void rc2014PokeMemory(uint16_t address, uint8_t value);
static inline uint8_t rc2014CpuReadMemory(uint16_t address);
static inline void rc2014CpuWriteMemory(uint16_t address, uint8_t value);
static uint8_t rc2014CpuReadPort(uint16_t address);
static void rc2014CpuWritePort(uint16_t address, uint8_t value);
static void RC2014_NOINLINE rc2014AdvanceTacts(uint32_t value);
static uint8_t rc2014InterruptVector(void);
static void rc2014AfterReturn(uint8_t opCode);

#define Z80_EXTERNAL_BUS 1
#define Z80_CAPTURE_BUS_EVENTS() rc2014CaptureBusEvents
#define Z80_ACCESS_LOG_NOINLINE 1
#define Z80_MEMORY_PTR() rc2014Store
#define Z80_READ_MEMORY(address) rc2014CpuReadMemory((uint16_t)(address))
#define Z80_WRITE_MEMORY(address, value) rc2014CpuWriteMemory((uint16_t)(address), (uint8_t)(value))
#define Z80_POKE_MEMORY(address, value) rc2014PokeMemory((uint16_t)(address), (uint8_t)(value))
#define Z80_READ_PORT(address) rc2014CpuReadPort((uint16_t)(address))
#define Z80_WRITE_PORT(address, value) rc2014CpuWritePort((uint16_t)(address), (uint8_t)(value))
/* No wait states, no contention; nothing drives /NMI, /WAIT or /BUSRQ in these kits (RP §3) */
#define Z80_TACT_PLUS_N(value) rc2014AdvanceTacts((uint32_t)(value))
/* The SIO gives the vector and watches for RETI; the 68B50 does neither (RP §7) */
#define Z80_INT_ACK() (cpu.interruptVector = rc2014InterruptVector())
#define Z80_AFTER_RETN() rc2014AfterReturn(cpu.opCode)
#include "../../../../z80/wasm/z80-history.h"
#include "../../../../z80/wasm/z80-profile.h"
#include "../../../../z80/wasm/z80.c"
#define Z80_EXPORT_PREFIX rc2014
#include "../../../../z80/wasm/z80-cpu-exports.c"

// -----------------------------------------------------------------------------
// RC2014 parts
// -----------------------------------------------------------------------------

/* The I/O log: every CPU port access while the IDE records, with the register that answered as the device */
#define Z80_IO_LOG 1
#define Z80_IO_LOG_FRAME() rc2014Frames
#define Z80_IO_LOG_FRAME_TACT() rc2014FrameTacts
#define Z80_IO_LOG_PC() rc2014IoLogPc
static uint16_t rc2014IoLogPc;
#include "../../../../z80/wasm/z80-io-log.c"

#include "rc2014-config.c"
#include "rc2014-lights.c"
#include "rc2014-memory.c"

/* The Compact Flash card. ASSUMED: busy for a quarter of a millisecond around each sector (Q5) */
#define CF_EXPORT_PREFIX rc2014
#define CF_BUSY_TACTS() (rc2014Clock / 4000u)
#define CF_ACTIVITY(on) rc2014SetLights(RC2014_LIGHT_CF, (uint8_t)(on))
#include "../../../common/wasm/cf-ide.c"

#include "rc2014-serial.c"

/* The clock module: a latch drives the chip's lines (RP §13), and RESET clears it. Bit 5 up takes the program's bit off the
   data line, so that the chip's can be read */
#define DS1302_EXPORT_PREFIX rc2014
#include "../../../common/wasm/ds1302.c"
static uint8_t rc2014RtcLatch;
static void rc2014RtcWrite(uint8_t value) {
  rc2014RtcLatch = value;
  ds1302Lines((value >> 4) & 1u, (value >> 6) & 1u, (value & 0x20u) ? 0u : value >> 7);
}
/* ASSUMED: the data bus's other seven lines, which nothing drives, read 1 (RP Q4) */
static uint8_t rc2014RtcRead(void) {
  const uint8_t line = (rc2014RtcLatch & 0x20u) ? ds1302Data() : rc2014RtcLatch >> 7;
  return (uint8_t)(0xfeu | line);
}

#include "rc2014-sound.c"

/* The table's entries of the two chips are 50h-57h and 60h-67h */
static inline uint8_t rc2014IsUart(uint8_t device) { return device >= RC2014_DEVICE_UART && device < RC2014_DEVICE_UART_DIVISOR; }
static inline uint32_t rc2014UartChip(uint8_t device) { return device >= RC2014_DEVICE_UART + RC2014_DEVICE_UART_B; }
/* A 16C550's register as the log names it: with LCR bit 7 the first two are the divisor's */
static uint8_t rc2014UartDevice(uint8_t device, uint8_t write) {
  const uint32_t second = rc2014UartChip(device);
  const uint8_t reg = device & 7u;
  if (reg < 2u && (uarts[second].lcr & 0x80u)) {
    return (uint8_t)(RC2014_DEVICE_UART_DIVISOR + reg + (write ? 2u : 0u) + (second ? 4u : 0u));
  }
  return device + (write ? RC2014_DEVICE_UART_WRITE : 0u);
}

/* A SIO port: its channel, and whether it is a control port */
static inline uint32_t rc2014SioChannel(uint8_t device) { return device & 0x40u ? (device >> 1) & 1u : (device >> 3) & 1u; }

/* ASSUMED: a port nothing answers reads FFh, as memory does (RP §4, Q4) */
static uint8_t rc2014CpuReadPort(uint16_t address) {
  uint8_t device = rc2014PortTable[address & 0xffu];
  uint8_t value = 0xffu;
  if ((device & 0xf8u) == RC2014_DEVICE_CF) {
    value = cfReadRegister(device & 7u);
    z80IoLogRecord(address, value, Z80_IO_LOG_READ, device);
    return value;
  }
  if (rc2014IsUart(device)) {
    const uint8_t named = rc2014UartDevice(device, 0u);
    value = uartRead(rc2014UartChip(device), device & 7u);
    z80IoLogRecord(address, value, Z80_IO_LOG_READ, named);
    return value;
  }
  switch (device) {
    case RC2014_DEVICE_ACIA_STATUS:
      value = aciaReadStatus();
      break;
    case RC2014_DEVICE_ACIA_RX:
      value = aciaReadData();
      break;
    case RC2014_DEVICE_DIGITAL_IN:
      value = rc2014DigitalButtons;
      break;
    case RC2014_DEVICE_SIO_CONTROL:
    case RC2014_DEVICE_SIO_CONTROL + RC2014_DEVICE_SIO_CHANNEL_B: {
      const uint32_t channel = rc2014SioChannel(device);
      device += RC2014_DEVICE_SIO_READ + sioPointer[channel];
      value = sioReadControl(channel);
      break;
    }
    case RC2014_DEVICE_SIO_DATA_A:
    case RC2014_DEVICE_SIO_DATA_B:
      value = sioReadData(rc2014SioChannel(device));
      break;
    /* --- The page register's counter steps at the end of the bus cycle, a read's too (RP §5); what INI then stores goes
       where the new page says */
    case RC2014_DEVICE_ROM_IN:
      rc2014SetPage(0u);
      break;
    case RC2014_DEVICE_PAGE_FLIP:
      rc2014SetPage(rc2014Page ^ 1u);
      break;
    case RC2014_DEVICE_RTC_IN:
      value = rc2014RtcRead();
      break;
    case RC2014_DEVICE_PSG_READ:
    case RC2014_DEVICE_PSG_REGISTER:
      device = RC2014_DEVICE_PSG_READ;
      value = rc2014SoundPeek();
      break;
    /* --- The Zed's page numbers and its latch, and the sound chip's other ports, do not see a read (RP §6, §14) */
    default:
      device = RC2014_DEVICE_NONE;
      break;
  }
  z80IoLogRecord(address, value, Z80_IO_LOG_READ, device);
  return value;
}

/* What a write does; returns the device the log names */
static uint8_t rc2014OutPort(uint16_t address, uint8_t value) {
  uint8_t device = rc2014PortTable[address & 0xffu];
  if ((device & 0xf8u) == RC2014_DEVICE_CF) {
    cfWriteRegister(device & 7u, value);
    return device + RC2014_DEVICE_CF_WRITE;
  }
  if (rc2014IsUart(device)) {
    const uint8_t named = rc2014UartDevice(device, 1u);
    uartWrite(rc2014UartChip(device), device & 7u, value);
    return named;
  }
  switch (device) {
    case RC2014_DEVICE_ACIA_STATUS:
      device = RC2014_DEVICE_ACIA_CONTROL;
      aciaWriteControl(value);
      break;
    case RC2014_DEVICE_ACIA_RX:
      device = RC2014_DEVICE_ACIA_TX;
      aciaWriteData(value);
      break;
    case RC2014_DEVICE_DIGITAL_IN:
      device = RC2014_DEVICE_DIGITAL_OUT;
      rc2014DigitalWrite(value);
      break;
    case RC2014_DEVICE_SIO_CONTROL:
    case RC2014_DEVICE_SIO_CONTROL + RC2014_DEVICE_SIO_CHANNEL_B: {
      const uint32_t channel = rc2014SioChannel(device);
      device += sioPointer[channel];
      sioWriteControl(channel, value);
      break;
    }
    case RC2014_DEVICE_SIO_DATA_A:
    case RC2014_DEVICE_SIO_DATA_B:
      sioWriteData(rc2014SioChannel(device), value);
      device |= 1u;
      break;
    case RC2014_DEVICE_ROM_IN:
      rc2014SetPage(0u);
      break;
    case RC2014_DEVICE_PAGE_FLIP:
      rc2014SetPage(rc2014Page ^ 1u);
      break;
    case RC2014_DEVICE_ZED_WINDOW:
    case RC2014_DEVICE_ZED_WINDOW + 1u:
    case RC2014_DEVICE_ZED_WINDOW + 2u:
    case RC2014_DEVICE_ZED_WINDOW + 3u:
      rc2014SetZedPage(device - RC2014_DEVICE_ZED_WINDOW, value);
      break;
    case RC2014_DEVICE_ZED_ENABLE:
      rc2014SetPage(value & 1u);
      break;
    case RC2014_DEVICE_RTC_IN:
      device = RC2014_DEVICE_RTC_OUT;
      rc2014RtcWrite(value);
      break;
    case RC2014_DEVICE_PSG_SELECT:
    case RC2014_DEVICE_PSG_REGISTER:
      device = RC2014_DEVICE_PSG_SELECT;
      sp128PsgAddressWrite(value);
      break;
    case RC2014_DEVICE_PSG_DATA:
      sp128PsgDataWrite(value);
      break;
    case RC2014_DEVICE_PSG_READ:
      device = RC2014_DEVICE_NONE;
      break;
    default:
      break;
  }
  return device;
}

static void rc2014CpuWritePort(uint16_t address, uint8_t value) {
  z80IoLogRecord(address, value, 0u, rc2014OutPort(address, value));
}

/* The IDE's port access: a read shows what the CPU would get and changes nothing, a write is the CPU's */
uint32_t rc2014ReadPort(uint32_t address) {
  const uint8_t device = rc2014PortTable[address & 0xffu];
  if ((device & 0xf8u) == RC2014_DEVICE_CF) return cfPeekRegister(device & 7u);
  if (rc2014IsUart(device)) return uartPeek(rc2014UartChip(device), device & 7u);
  switch (device) {
    case RC2014_DEVICE_ACIA_STATUS:
      return aciaReadStatus();
    case RC2014_DEVICE_ACIA_RX:
      return aciaRxData;
    case RC2014_DEVICE_DIGITAL_IN:
      return rc2014DigitalButtons;
    case RC2014_DEVICE_SIO_CONTROL:
    case RC2014_DEVICE_SIO_CONTROL + RC2014_DEVICE_SIO_CHANNEL_B:
      return sioPeekRegister(rc2014SioChannel(device), sioPointer[rc2014SioChannel(device)]);
    case RC2014_DEVICE_SIO_DATA_A:
    case RC2014_DEVICE_SIO_DATA_B:
      return rc2014SioGetRegister(rc2014SioChannel(device), 12u);
    case RC2014_DEVICE_RTC_IN:
      return rc2014RtcRead();
    case RC2014_DEVICE_PSG_READ:
    case RC2014_DEVICE_PSG_REGISTER:
      return rc2014SoundPeek();
    default:
      return 0xffu;
  }
}
void rc2014WritePort(uint32_t address, uint32_t value) { (void)rc2014OutPort((uint16_t)address, (uint8_t)value); }

/* A frame ends in one step: no step of the CPU is longer than an instruction */
static void rc2014EndFrame(void) {
  indEndFrame(rc2014TactsInCurrentFrame);
  if (rc2014ClockModule) ds1302Elapse(20u);
  if (rc2014SoundModule) rc2014SoundEndFrame(rc2014TactsInCurrentFrame);
  rc2014Frames++;
  rc2014FrameTacts -= rc2014TactsInCurrentFrame;
  rc2014FrameCompleted = 1u;
}

/* Every CPU clock step: the tact counter, the serial line and the frame accounting */
static void RC2014_NOINLINE rc2014AdvanceTacts(uint32_t value) {
  cpu.tacts += value;
  rc2014FrameTacts += value;
  if (rc2014SerialBusy()) rc2014SerialAdvance(value);
  if (cfBusyTacts) cfAdvance(value);
  if (flashBusyTacts) flashAdvance(value);
  if (rc2014SoundModule) rc2014SoundAdvance();
  if (rc2014FrameTacts >= rc2014TactsInCurrentFrame) rc2014EndFrame();
}

// -----------------------------------------------------------------------------
// The frame loop
// -----------------------------------------------------------------------------

static void rc2014BeginFrame(void) {
  rc2014ClockMultiplier = rc2014TargetClockMultiplier;
  rc2014TactsInCurrentFrame = RC2014_TACTS_IN_FRAME * rc2014ClockMultiplier;
  rc2014FrameCompleted = 0u;
  if (rc2014SoundModule) rc2014SoundNewFrame();
}

/*
 * One instruction: a new frame first if the last one completed, then the CPU cycles until the instruction is complete.
 * Returns whether the frame completed.
 */
uint32_t rc2014ExecuteInstruction(void) {
  if (rc2014FrameCompleted) rc2014BeginFrame();
  if (rc2014CaptureBusEvents) {
    z80ClearBusEvents();
    rc2014OpStartAddress = cpu.pc;
  }
  if (z80IoLogEnabled) rc2014IoLogPc = cpu.pc;
  do {
    z80ExecuteCpuCycle();
  } while (cpu.prefix != PREFIX_NONE);
  if ((cpu.halted != 0u) != (indLitSet[0] & RC2014_LIGHT_HALT)) rc2014SetLights(RC2014_LIGHT_HALT, cpu.halted ? 1u : 0u);
  return rc2014FrameCompleted;
}

#define Z80_DEBUG_LOOP_PREFIX rc2014
#define Z80_DEBUG_LOOP_FRAME_COMPLETED rc2014FrameCompleted
#define Z80_DEBUG_LOOP_STOP() cfHostWaiting()
#include "../../../../z80/wasm/z80-debug-loop.c"

/* Runs until the current frame completes (a frame stopped midway is finished), or the card asks the host for a sector */
uint32_t rc2014ExecuteFrame(void) {
  if (cfHostWaiting()) return 0u;
  do {
    rc2014CaptureBusEvents = rc2014TactsInCurrentFrame - rc2014FrameTacts <= RC2014_CAPTURE_WINDOW ? 1u : 0u;
    rc2014ExecuteInstruction();
    if (z80HistoryStopNow() != 0u) break;
  } while (!rc2014FrameCompleted && !cfHostWaiting());
  rc2014CaptureBusEvents = 1u;
  return 0u;
}

// -----------------------------------------------------------------------------
// Buffers
// -----------------------------------------------------------------------------

uint32_t rc2014MemoryPtr(void) { return (uint32_t)(uintptr_t)rc2014Store; }
uint32_t rc2014GetMemoryCapacity(void) { return RC2014_STORE_SIZE; }

// -----------------------------------------------------------------------------
// Lifecycle
// -----------------------------------------------------------------------------

/*
 * RESET reaches the CPU, the page register, the SIO and the 16C550, the Compact Flash card, the sound chip, the clock module's latch and the jumpers' new place. The RAM keeps its
 * contents, and the 68B50 and the terminal go on: neither is on the line (RP §3). So that chip still asks for its interrupt,
 * if it did
 */
static void rc2014ResetBoard(void) {
  z80SoftReset();
  rc2014SerialReset();
  rc2014MemoryReset();
  cfReset();
  rc2014RtcWrite(0u);
  rc2014SoundReset();
  rc2014SetLights(RC2014_LIGHT_HALT, 0u);
}

/* The frame's timing starts again, for the IDE's resets */
static void rc2014RestartFrames(void) {
  rc2014Frames = 0u;
  rc2014FrameTacts = 0u;
  rc2014FrameCompleted = 1u;
  rc2014ClockMultiplier = rc2014TargetClockMultiplier;
  rc2014TactsInCurrentFrame = RC2014_TACTS_IN_FRAME * rc2014ClockMultiplier;
}

/* The IDE's soft reset: the RESET button, with the frame's timing restarted */
void rc2014Reset(void) {
  rc2014RestartFrames();
  indLastTact = 0u;
  rc2014ResetBoard();
  rc2014SoundRestart();
}

/* The RESET button while the machine runs: the current frame goes on with its length */
void rc2014ResetLine(void) { rc2014ResetBoard(); }

/* Power on: the RAM zero-filled for determinism (the real contents are random), every register reset. The ROM stays */
void rc2014HardReset(void) {
  for (uint32_t i = RC2014_RAM_BASE; i < RC2014_STORE_SIZE; i++) rc2014Store[i] = 0u;
  z80Reset();
  rc2014RestartFrames();
  indReset();
  rc2014DigitalWrite(0u);
  rc2014DigitalButtons = 0u;
  rc2014BuildPortTable();
  rc2014SerialPowerOn();
  rc2014MemoryPowerOn();
  rc2014ResetBoard();
  rc2014SoundRestart();
}

// -----------------------------------------------------------------------------
// Timing
// -----------------------------------------------------------------------------

uint32_t rc2014GetBaseClockFrequency(void) { return rc2014Clock; }
/* The clock module's setting, before power-on: the crystal, divided */
void rc2014SetClock(uint32_t clock) {
  rc2014Clock = clock >= RC2014_CLOCK_LOWEST && clock <= RC2014_CLOCK && RC2014_CLOCK % clock == 0u ? clock : RC2014_CLOCK;
}
uint32_t rc2014GetTactsInFrame(void) { return RC2014_TACTS_IN_FRAME; }
uint32_t rc2014GetTactsInCurrentFrame(void) { return rc2014TactsInCurrentFrame; }
uint32_t rc2014GetFrames(void) { return rc2014Frames; }
uint32_t rc2014GetFrameTacts(void) { return rc2014FrameTacts; }
uint32_t rc2014GetFrameCompleted(void) { return rc2014FrameCompleted; }
uint32_t rc2014GetTacts(void) { return cpu.tacts; }
void rc2014SetTacts(uint32_t value) { cpu.tacts = value; }
uint32_t rc2014GetClockMultiplier(void) { return rc2014ClockMultiplier; }
void rc2014SetTargetClockMultiplier(uint32_t value) { rc2014TargetClockMultiplier = value > 0u ? value : 1u; }

// -----------------------------------------------------------------------------
// CPU
// -----------------------------------------------------------------------------

uint32_t rc2014GetCpuOpCode(void) { return cpu.opCode; }
uint32_t rc2014GetOpStartAddress(void) { return rc2014OpStartAddress; }

// -----------------------------------------------------------------------------
// Breakpoint conditions: the shared evaluator, reading memory through the map without side effects
// -----------------------------------------------------------------------------

#define COND_PEEK(address) ((uint32_t)rc2014PeekMemory((uint16_t)((address) & 0xffffu)))
#include "../../../../z80/wasm/z80-condition.c"

// -----------------------------------------------------------------------------
// Execution history: the shared recorder, with this machine's side-effect-free peek and its context
// (`src/common/history/contexts/rc2014Context.ts`):
//   0    the 8K bank of the ROM chip at 0000h
//   1    the memory module's number (bits 0-3), the ROM window's 8K pages (bits 4-6), PAGE (bit 7), on the Zed: paging is on
//   2    the lines: bit 0 RTS is high, bit 1 port B's RTS is high, bit 5 it is a 16C550, bit 6 the serial
//        chip is the SIO, bit 7 /INT is low
//   3    the Digital I/O module's LEDs
//   4-6  the 68B50: its control and status registers and the last character it received
//        the SIO: port A's RR0 and RR1 and the character it has to read
//   7-9  the SIO: port B's RR0 and RR1, and the causes under service
//   4-6  the 16C550: IIR, LSR and the character it has to read; 7-8 the second one's IIR and LSR
//   10   the Compact Flash card's status, 11 its error register
//   12-15 the Zed's page numbers, a window each
// -----------------------------------------------------------------------------

static inline void rc2014HistoryContext(uint32_t kind, uint8_t *out) {
  const uint8_t sio = rc2014HasSio();
  (void)kind;
  for (uint32_t i = 7u; i < 16u; i++) out[i] = 0u;
  out[0] = (uint8_t)rc2014GetRomBank();
  out[1] = (uint8_t)(rc2014MemoryModule | (rc2014RomPages << 4) | (rc2014Page << 7));
  const uint8_t uart = rc2014HasUart();
  out[2] = (uint8_t)(rc2014LineHeld(0u) | (rc2014HasPortB() ? rc2014LineHeld(1u) << 1 : 0u) | (uart ? 0x20u : 0u) |
                     (sio ? 0x40u : 0u) | (cpu.sigInt ? 0x80u : 0u));
  out[3] = rc2014DigitalLatch;
  if (rc2014CfModule && cfSectors) {
    out[10] = cfPeekRegister(CF_REG_STATUS);
    out[11] = cfPeekRegister(CF_REG_ERROR);
  }
  if (rc2014MemoryModule == RC2014_MEMORY_ZED) {
    for (uint32_t i = 0u; i < 4u; i++) out[12u + i] = rc2014ZedPages[i];
  }
  if (uart) {
    out[4] = uartPeek(0u, 2u);
    out[5] = uartPeek(0u, 5u);
    out[6] = (uint8_t)rc2014UartGetRegister(0u, 0u);
    out[7] = rc2014HasPortB() ? uartPeek(1u, 2u) : 0u;
    out[8] = rc2014HasPortB() ? uartPeek(1u, 5u) : 0u;
  } else if (sio) {
    out[4] = sioPeekRegister(0u, 0u);
    out[5] = sioPeekRegister(0u, 1u);
    out[6] = (uint8_t)rc2014SioGetRegister(0u, 12u);
    out[7] = sioPeekRegister(1u, 0u);
    out[8] = sioPeekRegister(1u, 1u);
    out[9] = sioUnderService;
  } else {
    out[4] = aciaControl;
    out[5] = aciaReadStatus();
    out[6] = aciaRxData;
  }
}

#define Z80_HISTORY_CAPACITY 65536u
#define Z80_HISTORY_PEEK(address) rc2014PeekMemory((uint16_t)((address) & 0xffffu))
#define Z80_HISTORY_CONTEXT(kind, out16) rc2014HistoryContext(kind, out16)
#define Z80_HISTORY_FRAME() rc2014Frames
#define Z80_HISTORY_FRAME_TACT() rc2014FrameTacts
#include "../../../../z80/wasm/z80-history.c"

// -----------------------------------------------------------------------------
// The access profile: a byte's profile offset is its place in the store; what nothing answers has none
// -----------------------------------------------------------------------------

#define Z80_PROFILE_FLAG_BYTES RC2014_STORE_SIZE
#define Z80_PROFILE_POOL_PAGES 16u
#define Z80_PROFILE_PHYS_READ(address) ((int32_t)rc2014ReadPlace((uint16_t)(address)))
#define Z80_PROFILE_PHYS_WRITE(address) ((int32_t)rc2014WritePlace((uint16_t)(address)))
#define Z80_PROFILE_FRAME_TICKS() cpu.tacts
#include "../../../../z80/wasm/z80-profile.c"
