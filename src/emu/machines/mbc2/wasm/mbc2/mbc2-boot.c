/*
 * The boot (`dev/research/z80-mbc2/README.md` §8, §9; plan §3.5, §3.6). The board has no ROM: at every RESET, IOS holds the
 * Z80, lets the user choose what to start when it must, loads the program into RAM and releases the Z80.
 *
 * Here it is a small state machine that takes the CPU's place in the frame (`mbc2BootStep`), so the terminal, the serial
 * line and the lights go on while the Z80 is held. The choices, their keys and their effects are the board's; the words
 * are Klive's own (plan D1), and they stay English, as a ROM's do.
 *
 * What it can start:
 * - Klive's own source: a program the host put here (Run). Every RESET loads it again, until the user picks another mode.
 * - A program to run under CP/M 2.2 (Run, with that choice): Disk Set 0 with Klive's own disk P: (`mbc2-disk.c`).
 * - iLoad: Klive's Intel HEX loader (`mbc2-iload.kz80.asm`).
 * - Basic, Forth, a Disk Set's operating system and AUTOBOOT.BIN, files on the SD card. The host puts the file into the
 *   boot image, as one request (`mbc2-disk.c`). Without the card or the file, a message, and a key tries again.
 */
#include "mbc2-iload.h"

#define MBC2_BOOT_IMAGE_SIZE 0x10000u
#define MBC2_BOOT_MAP_SIZE (MBC2_BOOT_IMAGE_SIZE / 8u)

/* The program's bytes at their addresses, and one bit per address that has one */
static uint8_t mbc2BootImage[MBC2_BOOT_IMAGE_SIZE];
static uint8_t mbc2BootMap[MBC2_BOOT_MAP_SIZE];
static uint16_t mbc2BootEntry;
static uint8_t mbc2BootPresent;

// -----------------------------------------------------------------------------
// What IOS keeps in its EEPROM (RP §9). The host stores it in the machine's configuration
// -----------------------------------------------------------------------------

#define MBC2_MODE_BASIC 0u
#define MBC2_MODE_FORTH 1u
#define MBC2_MODE_OS 2u
#define MBC2_MODE_AUTOBOOT 3u
#define MBC2_MODE_ILOAD 4u
#define MBC2_MODE_NONE 0xffu

static uint8_t mbc2BootMode = MBC2_MODE_NONE;

/* The line speeds in IOS's order (RP §5.4) */
#define MBC2_BAUD_COUNT 10u
static const uint32_t mbc2BaudRates[MBC2_BAUD_COUNT] = { 600u,   1200u,  2400u,  4800u,  9600u,
                                                         19200u, 28800u, 38400u, 57600u, 115200u };

static uint32_t mbc2BaudIndex(void) {
  for (uint32_t i = 0u; i < MBC2_BAUD_COUNT; i++) {
    if (mbc2BaudRates[i] == mbc2TargetBaud) return i;
  }
  return MBC2_BAUD_COUNT - 1u;
}

// -----------------------------------------------------------------------------
// The text IOS sends: queued here, sent as its transmit buffer has room, so the boot never waits
// -----------------------------------------------------------------------------

#define MBC2_BOOT_TEXT 2048u
static uint8_t mbc2BootText[MBC2_BOOT_TEXT];
static uint32_t mbc2BootTextHead;
static uint32_t mbc2BootTextTail;

static void MBC2_NOINLINE mbc2Say(const char *text) {
  for (; *text; text++) mbc2BootText[mbc2BootTextHead++ & (MBC2_BOOT_TEXT - 1u)] = (uint8_t)*text;
}

static void MBC2_NOINLINE mbc2SayNumber(uint32_t value) {
  char digits[11];
  uint32_t at = sizeof(digits) - 1u;
  digits[at] = 0;
  do {
    digits[--at] = (char)('0' + value % 10u);
    value /= 10u;
  } while (value != 0u);
  mbc2Say(&digits[at]);
}

/* The Disk Sets' operating systems (RP §6.1) */
static void MBC2_NOINLINE mbc2SayDiskSet(uint32_t set) {
  static const char *const names[MBC2_DISK_SETS] = { "CP/M 2.2", "QP/M", "CP/M 3", "UCSD Pascal", "Collapse OS", "Fuzix" };
  mbc2SayNumber(set);
  mbc2Say(", ");
  mbc2Say(names[set]);
}

static void MBC2_NOINLINE mbc2SayMode(uint32_t mode) {
  static const char *const names[] = { "Basic", "Forth", "", "AUTOBOOT.BIN", "Intel HEX loader" };
  if (mode == MBC2_MODE_OS) {
    mbc2Say("Disk Set ");
    mbc2SayDiskSet(mbc2DiskSet);
  } else {
    mbc2Say(names[mode]);
  }
}

// -----------------------------------------------------------------------------
// The states
// -----------------------------------------------------------------------------

#define MBC2_BOOT_HELD 0u
#define MBC2_BOOT_MENU 1u
#define MBC2_BOOT_PICK_SET 2u
#define MBC2_BOOT_PICK_BAUD 3u
/* The host was asked for a boot file; no step runs before it answers */
#define MBC2_BOOT_LOADING 7u
#define MBC2_BOOT_NO_CARD 4u
/* The program is loaded; the Z80 starts when IOS's last text is in its buffer */
#define MBC2_BOOT_RELEASE 5u
#define MBC2_BOOT_DONE 6u

static uint8_t mbc2BootState;
static uint8_t mbc2BootPick;
/* The host asks for the menu at the next RESET: USER held, in one step (Machine > Boot Menu) */
static uint8_t mbc2BootMenuWanted;

/* IOS holds /RESET low: the Z80 executes nothing */
static uint8_t mbc2CpuHeld = 1u;

/* IOS's light blinks while it waits for a key: 0.3 s each way (IOS L2096-2101) */
#define MBC2_BOOT_BLINK_FRAMES 15u
static uint32_t mbc2BootBlinkFrame;

static void mbc2DropReceived(void) { mbc2RxTail = mbc2RxHead; }

/* A program is in RAM: the JP to its start first, as the board loads it */
static void mbc2BootJump(uint16_t entry) {
  if (entry == 0u) return;
  mbc2PokeMemory(0u, 0xc3u);
  mbc2PokeMemory(1u, (uint8_t)entry);
  mbc2PokeMemory(2u, (uint8_t)(entry >> 8));
}

/* The host's program, from the lowest address up. HL is left after the last byte; SP is not set (RP §3) */
static void mbc2BootLoadProgram(void) {
  mbc2BootJump(mbc2BootEntry);
  for (uint32_t a = 0u; a < MBC2_BOOT_IMAGE_SIZE; a++) {
    if (!((mbc2BootMap[a >> 3] >> (a & 7u)) & 1u)) continue;
    mbc2PokeMemory((uint16_t)a, mbc2BootImage[a]);
    HL = (uint16_t)(a + 1u);
  }
}

static void mbc2BootLoadILoad(void) {
  mbc2BootJump(MBC2_ILOAD_ADDRESS);
  for (uint32_t i = 0u; i < sizeof(mbc2ILoadImage); i++) {
    mbc2PokeMemory((uint16_t)(MBC2_ILOAD_ADDRESS + i), mbc2ILoadImage[i]);
  }
  HL = (uint16_t)(MBC2_ILOAD_ADDRESS + sizeof(mbc2ILoadImage));
}

/* The boot files, by mode and Disk Set, and where each is loaded (RP §6.1) */
#define MBC2_BOOT_FUZIX 7u
static const struct {
  const char *name;
  uint16_t address;
} mbc2BootFiles[] = {
  { "BASIC47.BIN", 0x0000u }, { "FORTH13.BIN", 0x0100u }, { "CPM22.BIN", 0xd1e0u },
  { "QPMLDR.BIN", 0x0080u },  { "CPMLDR.COM", 0x0100u },  { "UCSDLDR.BIN", 0x0000u },
  { "COS.BIN", 0x0000u },     { "FUZIX.BIN", 0x0000u },   { "AUTOBOOT.BIN", 0x0000u }
};

/* The host has a program: on the bare board, or under CP/M */
static inline uint8_t mbc2HostProgram(void) { return mbc2BootPresent | mbc2CpmProgram; }

static uint32_t mbc2BootFile(void) {
  if (mbc2CpmProgram) return 2u;
  if (mbc2BootMode == MBC2_MODE_OS) return 2u + mbc2DiskSet;
  return mbc2BootMode == MBC2_MODE_AUTOBOOT ? 8u : mbc2BootMode;
}

static void mbc2BootAskFile(void) {
  mbc2Say("\r\nLoading ");
  mbc2Say(mbc2BootFiles[mbc2BootFile()].name);
  mbc2Say("\r\n");
  mbc2BootState = MBC2_BOOT_LOADING;
  mbc2AskHost(MBC2_ASK_BOOT, MBC2_BOOT_FILE_BASE + mbc2BootFile());
}

/* The host answered: the program from the boot image into RAM, or a message */
static void MBC2_NOINLINE mbc2BootFileLoaded(void) {
  const uint32_t file = mbc2BootFile();
  if (mbc2HostResult != MBC2_ERR_NONE) {
    if (mbc2HostResult == 2u) {
      mbc2Say("There is no SD card.");
    } else {
      mbc2Say(mbc2BootFiles[file].name);
      mbc2Say(mbc2HostResult == 3u ? " is not on the SD card." : " cannot be read.");
    }
    mbc2Say(" Press a key to try again.\r\n");
    mbc2DropReceived();
    mbc2BootState = MBC2_BOOT_NO_CARD;
    return;
  }
  /* --- IOS leaves the card mounted and the boot file open, read to its end */
  mbc2CardMounted = 1u;
  mbc2FileOpened(MBC2_ERR_NONE, mbc2HostSize);
  mbc2FilePosition = mbc2HostSize;
  const uint16_t address = mbc2BootFiles[file].address;
  mbc2BootJump(address);
  for (uint32_t i = 0u; i < mbc2HostSize && i < MBC2_BOOT_IMAGE_SIZE; i++) {
    mbc2PokeMemory((uint16_t)(address + i), mbc2BootImage[i]);
  }
  HL = (uint16_t)(address + mbc2HostSize);
  /* --- Basic starts with the serial interrupt on, Fuzix with both (RP §7) */
  if (file == MBC2_MODE_BASIC) mbc2IrqEnabled = MBC2_IRQ_RX;
  if (file == MBC2_BOOT_FUZIX) mbc2IrqEnabled = MBC2_IRQ_RX | MBC2_IRQ_TICK;
  mbc2BootState = MBC2_BOOT_RELEASE;
}

static void MBC2_NOINLINE mbc2BootMenu(void) {
  mbc2DropReceived();
  mbc2BootState = MBC2_BOOT_MENU;
  mbc2Say("\r\nZ80-MBC2 boot menu\r\n\r\n");
  if (mbc2HostProgram()) {
    mbc2Say(" 0  Start the program from Klive again\r\n");
  } else if (mbc2BootMode != MBC2_MODE_NONE) {
    mbc2Say(" 0  Start as before: ");
    mbc2SayMode(mbc2BootMode);
    mbc2Say("\r\n");
  }
  mbc2Say(" 1  Basic\r\n 2  Forth\r\n 3  Choose a Disk Set and start it (now ");
  mbc2SayDiskSet(mbc2DiskSet);
  mbc2Say(")\r\n 4  AUTOBOOT.BIN\r\n 5  Load an Intel HEX file from the serial line\r\n 6  Run the Z80 at ");
  mbc2Say(mbc2TargetClockFrequency == MBC2_CLOCK_LOW ? "8" : "4");
  mbc2Say(" MHz\r\n 7  Turn CP/M's Autoexec ");
  mbc2Say(mbc2AutoExec ? "off" : "on");
  mbc2Say("\r\n 8  Choose the serial speed (now ");
  mbc2SayNumber(mbc2BaudRates[mbc2BaudIndex()]);
  mbc2Say(")\r\n\r\nYour choice: ");
}

/* Starts what the stored mode names */
static void MBC2_NOINLINE mbc2BootStart(void) {
  mbc2BootState = MBC2_BOOT_RELEASE;
  if (mbc2BootPresent) {
    mbc2BootLoadProgram();
  } else if (mbc2CpmProgram) {
    mbc2BootAskFile();
  } else if (mbc2BootMode == MBC2_MODE_ILOAD) {
    mbc2BootLoadILoad();
  } else if (mbc2BootMode == MBC2_MODE_NONE) {
    /* --- A setting changed on a board with no mode yet: there is nothing to start, so ask again */
    mbc2BootMenu();
  } else {
    mbc2BootAskFile();
  }
}

/* The modes a user picks are kept, and take the place of the host's program */
static void mbc2BootChoose(uint8_t mode) {
  mbc2BootMode = mode;
  mbc2BootPresent = 0u;
  mbc2CpmProgram = 0u;
  mbc2BootStart();
}

static void MBC2_NOINLINE mbc2BootOffer(void) {
  mbc2Say("\r\x1b[K");
  if (mbc2BootState == MBC2_BOOT_PICK_SET) {
    mbc2Say("Disk Set ");
    mbc2SayDiskSet(mbc2BootPick);
  } else {
    mbc2SayNumber(mbc2BaudRates[mbc2BootPick]);
    mbc2Say(" baud");
  }
}

static void mbc2BootPickFrom(uint8_t state, uint32_t current) {
  mbc2BootState = state;
  mbc2BootPick = (uint8_t)current;
  mbc2Say("Enter takes it, Esc leaves it as it was, any other key shows the next.\r\n");
  mbc2BootOffer();
}

static void MBC2_NOINLINE mbc2BootMenuKey(uint8_t key) {
  const uint8_t lowest = mbc2HostProgram() || mbc2BootMode != MBC2_MODE_NONE ? '0' : '1';
  if (key < lowest || key > '8') return;
  const char echo[2] = { (char)key, 0 };
  mbc2Say(echo);
  mbc2Say("\r\n");
  switch (key) {
    case '0':
      mbc2BootStart();
      break;
    case '3':
      mbc2BootPickFrom(MBC2_BOOT_PICK_SET, mbc2DiskSet);
      break;
    case '6':
      /* --- The clock starts when the program does, so this start has it already */
      mbc2TargetClockFrequency = mbc2TargetClockFrequency == MBC2_CLOCK_LOW ? MBC2_CLOCK_HIGH : MBC2_CLOCK_LOW;
      mbc2BootStart();
      break;
    case '7':
      mbc2AutoExec ^= 1u;
      mbc2BootStart();
      break;
    case '8':
      mbc2BootPickFrom(MBC2_BOOT_PICK_BAUD, mbc2BaudIndex());
      break;
    default:
      mbc2BootChoose((uint8_t)(key - '1'));
      break;
  }
}

static void MBC2_NOINLINE mbc2BootPickKey(uint8_t key) {
  const uint8_t sets = mbc2BootState == MBC2_BOOT_PICK_SET;
  if (key != 0x0du && key != 0x1bu) {
    mbc2BootPick = (uint8_t)((mbc2BootPick + 1u) % (sets ? MBC2_DISK_SETS : MBC2_BAUD_COUNT));
    mbc2BootOffer();
    return;
  }
  mbc2Say("\r\n");
  if (key == 0x1bu) {
    /* --- The board starts the stored mode here (IOS L615-620) */
    mbc2BootStart();
  } else if (sets) {
    mbc2DiskSet = mbc2BootPick;
    mbc2BootChoose(MBC2_MODE_OS);
  } else {
    if (mbc2BaudRates[mbc2BootPick] != mbc2TargetBaud) mbc2Say("The new speed starts at the next RESET.\r\n");
    mbc2TargetBaud = mbc2BaudRates[mbc2BootPick];
    mbc2BootStart();
  }
}

/* IOS's turn while it holds the Z80: its text goes out, and a key is answered once all of it has been sent */
static void MBC2_NOINLINE mbc2BootStep(void) {
  if (mbc2BootState == MBC2_BOOT_LOADING) mbc2BootFileLoaded();
  while (mbc2BootTextTail != mbc2BootTextHead && mbc2TxFree() != 0u) {
    mbc2SerialTransmit(mbc2BootText[mbc2BootTextTail++ & (MBC2_BOOT_TEXT - 1u)]);
  }
  if (mbc2BootTextTail != mbc2BootTextHead) return;
  if (mbc2BootState == MBC2_BOOT_RELEASE) {
    mbc2BootState = MBC2_BOOT_DONE;
    if (mbc2ClockFrequency != mbc2TargetClockFrequency) mbc2ApplyClockSpeed();
    mbc2DropReceived();
    mbc2SetLights(MBC2_LIGHT_IOS, 1u);
    mbc2CpuHeld = 0u;
    return;
  }
  if (mbc2Frames - mbc2BootBlinkFrame >= MBC2_BOOT_BLINK_FRAMES) {
    mbc2BootBlinkFrame = mbc2Frames;
    mbc2SetLights(MBC2_LIGHT_IOS, (indLitSet[0] & MBC2_LIGHT_IOS) ? 0u : 1u);
  }
  if (mbc2RxCount() == 0u) return;
  const uint8_t key = mbc2SerialTake();
  if (mbc2BootState == MBC2_BOOT_MENU) mbc2BootMenuKey(key);
  else if (mbc2BootState == MBC2_BOOT_NO_CARD) mbc2BootStart();
  else mbc2BootPickKey(key);
}

/*
 * RESET: OS bank 0, the Z80 held. The menu appears when USER is held, when the host asks for it, or when there is nothing
 * to start. The Z80 is released by the first step after the RESET at the earliest (`mbc2BootStep`), so a run to the
 * program's first address stops there, also when that is 0000h, where the Z80 stands all along.
 */
static void mbc2Boot(void) {
  mbc2SelectBank(0u);
  mbc2CpuHeld = 1u;
  mbc2BootTextHead = mbc2BootTextTail = 0u;
  mbc2BootBlinkFrame = mbc2Frames;
  mbc2SetLights(MBC2_LIGHT_IOS, 0u);
  const uint8_t menu = mbc2UserKey || mbc2BootMenuWanted || (!mbc2HostProgram() && mbc2BootMode == MBC2_MODE_NONE);
  mbc2BootMenuWanted = 0u;
  if (menu) mbc2BootMenu();
  else mbc2BootStart();
}

// -----------------------------------------------------------------------------
// The host's side
// -----------------------------------------------------------------------------

uint32_t mbc2BootImagePtr(void) { return (uint32_t)(uintptr_t)mbc2BootImage; }
uint32_t mbc2BootMapPtr(void) { return (uint32_t)(uintptr_t)mbc2BootMap; }
uint32_t mbc2GetBootImageCapacity(void) { return MBC2_BOOT_IMAGE_SIZE; }
uint32_t mbc2GetBootMapCapacity(void) { return MBC2_BOOT_MAP_SIZE; }
/* The program just uploaded, from the next RESET on; `present` 0 takes it away */
void mbc2SetBootProgram(uint32_t entry, uint32_t present) {
  mbc2BootEntry = (uint16_t)entry;
  mbc2BootPresent = present ? 1u : 0u;
  mbc2CpmProgram = 0u;
}
/* The program is on the host's disk P:, to run under CP/M 2.2, from the next RESET on */
void mbc2SetCpmProgram(uint32_t present) {
  mbc2CpmProgram = present ? 1u : 0u;
  if (present) mbc2BootPresent = 0u;
}
uint32_t mbc2GetCpmProgram(void) { return mbc2CpmProgram; }
uint32_t mbc2GetBootProgramPresent(void) { return mbc2BootPresent; }
void mbc2SetBootMode(uint32_t mode) { mbc2BootMode = mode <= MBC2_MODE_ILOAD ? (uint8_t)mode : MBC2_MODE_NONE; }
uint32_t mbc2GetBootMode(void) { return mbc2BootMode; }
void mbc2SetDiskSet(uint32_t set) { mbc2DiskSet = set < MBC2_DISK_SETS ? (uint8_t)set : 0u; }
uint32_t mbc2GetDiskSet(void) { return mbc2DiskSet; }
void mbc2SetAutoExec(uint32_t on) { mbc2AutoExec = on ? 1u : 0u; }
uint32_t mbc2GetAutoExec(void) { return mbc2AutoExec; }
/* The kept clock and speed: what the next RESET starts with */
uint32_t mbc2GetKeptClock(void) { return mbc2TargetClockFrequency; }
uint32_t mbc2GetKeptBaud(void) { return mbc2TargetBaud; }
void mbc2WantBootMenu(void) { mbc2BootMenuWanted = 1u; }
uint32_t mbc2GetBootState(void) { return mbc2BootState; }
uint32_t mbc2GetCpuHeld(void) { return mbc2CpuHeld; }
