/*
 * IOS, the ATmega32A's firmware, as the Z80 sees it (`dev/research/z80-mbc2/README.md` §5): two ports, told apart by A0
 * alone, and numbered operations behind them.
 *
 *   OUT odd    STORE OPCODE      the operation to run; the byte counter restarts
 *   OUT even   EXECUTE WRITE     a byte for the stored operation
 *   IN  even   EXECUTE READ      a byte from the stored operation
 *   IN  odd    SERIAL RX         a received character, or FFh; needs no opcode and leaves the stored one alone
 *
 * A one-byte operation leaves FFh, "no operation", behind it.
 *
 * The disk operations (09h-0Ch, 85h-87h) are in `mbc2-disk.c`; the port expander's (03h-08h, 81h, 82h) and the printer
 * port's (11h, 12h, 8Ah) in `mbc2-options.c`.
 */

#define MBC2_OP_USER_LED 0x00u
#define MBC2_OP_SERIAL_TX 0x01u
#define MBC2_OP_GPIOA_WRITE 0x03u
#define MBC2_OP_GPPUB_WRITE 0x08u
#define MBC2_OP_SELDISK 0x09u
#define MBC2_OP_SELTRACK 0x0au
#define MBC2_OP_SELSECT 0x0bu
#define MBC2_OP_WRITESECT 0x0cu
#define MBC2_OP_SETBANK 0x0du
#define MBC2_OP_SETIRQ 0x0eu
#define MBC2_OP_SETTICK 0x0fu
#define MBC2_OP_SETOPT 0x10u
#define MBC2_OP_SETSPP 0x11u
#define MBC2_OP_WRSPP 0x12u
#define MBC2_OP_USER_KEY 0x80u
#define MBC2_OP_GPIOA_READ 0x81u
#define MBC2_OP_GPIOB_READ 0x82u
#define MBC2_OP_SYSFLAGS 0x83u
#define MBC2_OP_DATETIME 0x84u
#define MBC2_OP_ERRDISK 0x85u
#define MBC2_OP_READSECT 0x86u
#define MBC2_OP_SDMOUNT 0x87u
#define MBC2_OP_ATXBUFF 0x88u
#define MBC2_OP_SYSIRQ 0x89u
#define MBC2_OP_GETSPP 0x8au
#define MBC2_OP_NONE 0xffu

/* The I/O log's device numbers for the two accesses that are not an operation (`src/common/mbc2/iosOperations.ts`) */
#define MBC2_DEVICE_STORE 0xf0u
#define MBC2_DEVICE_SERIAL_RX 0xf1u

/*
 * How long IOS holds the Z80, in microseconds, by kind of operation. ASSUMED: no source gives a number (RP Q2). 30 us is
 * a guess from the size of the firmware's service code; a program without I/O is not affected.
 */
#define MBC2_US_STORE 30u
#define MBC2_US_WRITE 30u
#define MBC2_US_READ 30u
#define MBC2_US_SERIAL_RX 30u
#define MBC2_US_INT_ACK 30u

static uint8_t mbc2Opcode = MBC2_OP_NONE;
static uint32_t mbc2ByteCount;
static uint8_t mbc2UserLed;
static uint8_t mbc2UserKey;
static uint8_t mbc2WarmBootMessage;
static uint8_t mbc2LastRxEmpty;
static uint8_t mbc2AutoExec;

#include "mbc2-disk.c"

/*
 * The interrupts (RP §7): one line, /INT, and two causes.
 *
 * - Serial Rx: raised when a character waits, the interrupt is on and SERIAL RX was read since the last one.
 * - Systick: raised when more than its period has passed since the last one. The time also runs while it is off, so it may
 *   come at once when a program turns it on.
 * The acknowledge releases the line, and so does every SERIAL RX read, whatever raised it: a Systick not accepted by then
 * is lost, but its SYSIRQ bit stays.
 */
#define MBC2_IRQ_RX 0x01u
#define MBC2_IRQ_TICK 0x02u
#define MBC2_TICK_DEFAULT 100u

static uint8_t mbc2IrqEnabled;
static uint8_t mbc2IrqStatus;
static uint8_t mbc2RxIrqArmed = 1u;
static uint32_t mbc2TickPeriod = MBC2_TICK_DEFAULT;
static uint32_t mbc2TickElapsed;

static inline void mbc2RaiseInt(uint8_t cause) {
  mbc2IrqStatus |= cause;
  cpu.sigInt = 1u;
}

/* A character waits, or a program turned the interrupt on or read SERIAL RX: is it time for an Rx interrupt? */
static void mbc2CheckRxIrq(void) {
  if (!(mbc2IrqEnabled & MBC2_IRQ_RX) || !mbc2RxIrqArmed || mbc2RxCount() == 0u) return;
  mbc2RxIrqArmed = 0u;
  mbc2RaiseInt(MBC2_IRQ_RX);
}

/* Time passes: the Systick's period, in real time at any clock and multiplier */
static void MBC2_NOINLINE mbc2TickAdvance(uint32_t tacts) {
  const uint32_t limit = mbc2ClockFrequency / 1000u * mbc2ClockMultiplier * mbc2TickPeriod;
  mbc2TickElapsed += tacts;
  if (mbc2TickElapsed <= limit) return;
  if (!(mbc2IrqEnabled & MBC2_IRQ_TICK)) {
    /* --- Past the longest period: enough to come at once, and never an overflow */
    mbc2TickElapsed = limit + 1u;
    return;
  }
  mbc2TickElapsed = 0u;
  mbc2RaiseInt(MBC2_IRQ_TICK);
}

static void mbc2ResetIos(void) {
  mbc2IrqEnabled = 0u;
  mbc2IrqStatus = 0u;
  mbc2RxIrqArmed = 1u;
  mbc2TickPeriod = MBC2_TICK_DEFAULT;
  mbc2TickElapsed = 0u;
  mbc2ResetGpio();
  mbc2ResetDisk();
  mbc2Opcode = MBC2_OP_NONE;
  mbc2ByteCount = 0u;
  mbc2UserLed = 0u;
  mbc2WarmBootMessage = 0u;
  mbc2LastRxEmpty = 0u;
}

/* The WAIT flip-flop is set and IOS serves the cycle */
static void mbc2Service(uint32_t microseconds) {
  mbc2SetLights(MBC2_LIGHT_IO_OP, 1u);
  mbc2AdvanceTacts((mbc2ClockFrequency / 1000u) * mbc2ClockMultiplier * microseconds / 1000u);
}

static inline void mbc2Release(void) { mbc2SetLights(MBC2_LIGHT_IO_OP, 0u); }

/* SYSFLAGS (RP §5.3): bit 0 Autoexec (off while Klive types the program's name), 1 RTC, 2 a character waits, 3 the last SERIAL RX was empty, 4 warm boot message */
static inline uint8_t mbc2SysFlags(void) {
  return (uint8_t)((mbc2AutoExec && !mbc2CpmProgram ? 0x01u : 0u) | (mbc2RtcPresent ? 0x02u : 0u) | (mbc2RxCount() != 0u ? 0x04u : 0u) | (mbc2LastRxEmpty ? 0x08u : 0u) |
                   (mbc2WarmBootMessage ? 0x10u : 0u));
}

static void mbc2ExecuteWrite(uint8_t value) {
  switch (mbc2Opcode) {
    case MBC2_OP_USER_LED:
      mbc2UserLed = value & 1u;
      mbc2SetLights(MBC2_LIGHT_USER, mbc2UserLed);
      break;
    case MBC2_OP_SERIAL_TX:
      mbc2SerialTransmit(value);
      break;
    case MBC2_OP_SELDISK:
      mbc2SelectDisk(value);
      break;
    case MBC2_OP_SELTRACK:
      if (mbc2ByteCount == 0u) {
        mbc2Track = value;
        mbc2ByteCount++;
        return;
      }
      mbc2Track = ((uint32_t)value << 8) | (mbc2Track & 0xffu);
      mbc2JudgeSector();
      break;
    case MBC2_OP_SELSECT:
      mbc2Sector = value;
      mbc2JudgeSector();
      break;
    case MBC2_OP_WRITESECT:
      mbc2WriteSectorByte(mbc2ByteCount++, value);
      return;
    case MBC2_OP_SETBANK:
      mbc2SelectBank(value);
      break;
    case MBC2_OP_SETIRQ:
      mbc2IrqEnabled = value & (MBC2_IRQ_RX | MBC2_IRQ_TICK);
      mbc2CheckRxIrq();
      break;
    case MBC2_OP_SETTICK:
      if (value != 0u) mbc2TickPeriod = value;
      break;
    case MBC2_OP_SETOPT:
      mbc2WarmBootMessage = value & 1u;
      break;
    case MBC2_OP_SETSPP:
      mbc2SppSetup(value);
      break;
    case MBC2_OP_WRSPP:
      mbc2SppWrite(value);
      break;
    default:
      if (mbc2Opcode >= MBC2_OP_GPIOA_WRITE && mbc2Opcode <= MBC2_OP_GPPUB_WRITE) mbc2GpioWrite(mbc2Opcode, value);
      break;
  }
  mbc2ByteCount++;
  mbc2Opcode = MBC2_OP_NONE;
}

static uint8_t mbc2ExecuteRead(void) {
  uint8_t value = 0u;
  switch (mbc2Opcode) {
    case MBC2_OP_USER_KEY:
      value = mbc2UserKey;
      break;
    case MBC2_OP_SYSFLAGS:
      value = mbc2SysFlags();
      break;
    case MBC2_OP_GPIOA_READ:
    case MBC2_OP_GPIOB_READ:
      value = (uint8_t)mbc2GetGpioPins(mbc2Opcode - MBC2_OP_GPIOA_READ);
      break;
    case MBC2_OP_DATETIME:
      /* --- Without the module, or after the seventh byte, 00h and the operation ends (IOS L1739-1763) */
      if (!mbc2RtcPresent || mbc2ByteCount >= sizeof(mbc2RtcLatch)) {
        mbc2Opcode = MBC2_OP_NONE;
        break;
      }
      if (mbc2ByteCount == 0u) mbc2RtcTake();
      value = mbc2RtcLatch[mbc2ByteCount];
      break;
    case MBC2_OP_ERRDISK:
      value = mbc2DiskError;
      break;
    case MBC2_OP_READSECT:
      return mbc2ReadSectorByte(mbc2ByteCount++);
    case MBC2_OP_SDMOUNT:
      value = mbc2MountCard();
      break;
    case MBC2_OP_ATXBUFF:
      value = (uint8_t)mbc2TxFree();
      break;
    case MBC2_OP_SYSIRQ:
      value = mbc2IrqStatus;
      mbc2IrqStatus = 0u;
      break;
    case MBC2_OP_GETSPP:
      value = mbc2SppStatus();
      break;
    default:
      break;
  }
  mbc2ByteCount++;
  if (mbc2Opcode != MBC2_OP_DATETIME) mbc2Opcode = MBC2_OP_NONE;
  return value;
}

static uint8_t mbc2ReceiveRead(void) {
  mbc2LastRxEmpty = mbc2RxCount() == 0u ? 1u : 0u;
  const uint8_t value = mbc2LastRxEmpty ? 0xffu : mbc2SerialTake();
  cpu.sigInt = 0u;
  mbc2IrqStatus &= (uint8_t)~MBC2_IRQ_RX;
  mbc2RxIrqArmed = 1u;
  mbc2CheckRxIrq();
  return value;
}

/* The acknowledge cycle: IOS serves it as it does an I/O cycle, and releases /INT */
static void mbc2InterruptAcknowledge(void) {
  cpu.sigInt = 0u;
  mbc2Service(MBC2_US_INT_ACK);
  mbc2Release();
}

/*
 * The I/O log's row for an operation's byte. A sector is 512 of them, an eighth of the ring, so READSECT and WRITESECT get
 * one row at their first byte, unless the host asks for each: the sector in the disk's file, and the disk, or the error.
 */
static uint8_t mbc2IoLogEachByte;

static void MBC2_NOINLINE mbc2LogExecute(uint16_t address, uint8_t value, uint8_t flags, uint8_t device, uint32_t at) {
  if (!z80IoLogEnabled) return;
  if (mbc2IoLogEachByte || (device != MBC2_OP_READSECT && device != MBC2_OP_WRITESECT)) {
    z80IoLogRecord(address, value, flags, device);
  } else if (at == 0u) {
    flags |= Z80_IO_LOG_EVENT_BLOCK;
    if (mbc2DiskError != MBC2_ERR_NONE) z80IoLogRecord(mbc2DiskError, 0u, flags | Z80_IO_LOG_EVENT_SERIAL_ERROR, device);
    else z80IoLogRecord((uint16_t)(mbc2FilePosition / MBC2_SECTOR), (uint8_t)(mbc2File % MBC2_DISKS_PER_SET), flags, device);
  }
}
void mbc2IoLogSetEachByte(uint32_t on) { mbc2IoLogEachByte = on ? 1u : 0u; }

static uint8_t mbc2CpuReadPort(uint16_t address) {
  const uint8_t odd = address & 1u;
  const uint8_t device = odd ? MBC2_DEVICE_SERIAL_RX : mbc2Opcode;
  const uint32_t at = mbc2ByteCount;
  mbc2Service(odd ? MBC2_US_SERIAL_RX : MBC2_US_READ);
  const uint8_t value = odd ? mbc2ReceiveRead() : mbc2ExecuteRead();
  mbc2LogExecute(address, value, Z80_IO_LOG_READ, device, at);
  mbc2Release();
  return value;
}

static void mbc2PutPort(uint16_t address, uint8_t value) {
  if (address & 1u) {
    mbc2Opcode = value;
    mbc2ByteCount = 0u;
    mbc2DiskStored();
  } else {
    mbc2ExecuteWrite(value);
  }
}

static void mbc2CpuWritePort(uint16_t address, uint8_t value) {
  const uint8_t odd = address & 1u;
  mbc2Service(odd ? MBC2_US_STORE : MBC2_US_WRITE);
  const uint8_t device = odd ? MBC2_DEVICE_STORE : mbc2Opcode;
  const uint32_t at = mbc2ByteCount;
  mbc2PutPort(address, value);
  mbc2LogExecute(address, value, 0u, device, at);
  mbc2Release();
}

/*
 * The IDE's port access. A read has no side effects: it shows what SERIAL RX would return, and for the even port
 * the stored opcode's one-byte result. A write does what the CPU's does, without its time and its I/O log row.
 */
uint32_t mbc2ReadPort(uint32_t address) {
  if (address & 1u) return mbc2RxCount() == 0u ? 0xffu : mbc2RxBuffer[mbc2RxTail & (MBC2_RX_BUFFER_MAX - 1u)];
  switch (mbc2Opcode) {
    case MBC2_OP_USER_KEY:
      return mbc2UserKey;
    case MBC2_OP_SYSFLAGS:
      return mbc2SysFlags();
    case MBC2_OP_GPIOA_READ:
    case MBC2_OP_GPIOB_READ:
      return mbc2GetGpioPins(mbc2Opcode - MBC2_OP_GPIOA_READ);
    case MBC2_OP_ERRDISK:
      return mbc2DiskError;
    case MBC2_OP_ATXBUFF:
      return mbc2TxFree();
    case MBC2_OP_SYSIRQ:
      return mbc2IrqStatus;
    case MBC2_OP_GETSPP:
      return mbc2SppStatus();
    default:
      return 0u;
  }
}
void mbc2WritePort(uint32_t address, uint32_t value) { mbc2PutPort((uint16_t)address, (uint8_t)value); }

/* The USER key (SW1) */
void mbc2SetUserKey(uint32_t down) { mbc2UserKey = down ? 1u : 0u; }

uint32_t mbc2GetOpcode(void) { return mbc2Opcode; }
uint32_t mbc2GetByteCount(void) { return mbc2ByteCount; }
uint32_t mbc2GetUserLed(void) { return mbc2UserLed; }
/* What the interrupts stand at: bits 0-1 enabled, 4-5 SYSIRQ's, 8 the line; and the Systick's period in ms */
uint32_t mbc2GetIrqState(void) {
  return mbc2IrqEnabled | ((uint32_t)mbc2IrqStatus << 4) | (cpu.sigInt ? 0x100u : 0u);
}
uint32_t mbc2GetTickPeriod(void) { return mbc2TickPeriod; }
uint32_t mbc2GetSysFlags(void) { return mbc2SysFlags(); }
