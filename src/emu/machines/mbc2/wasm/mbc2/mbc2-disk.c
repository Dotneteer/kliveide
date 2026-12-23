/*
 * The SD card as IOS uses it (`dev/research/z80-mbc2/README.md` §6; plan §3.3): the disk operations 09h-0Ch and 85h-87h,
 * and the one request at a time the host answers.
 *
 * IOS reads and writes files with Petit FatFs: a mounted card, one open file and a position in it. SELDISK opens a disk's
 * file; SELTRACK and SELSECT only store numbers; READSECT and WRITESECT go to the sector at their first byte.
 *
 * The host has the files, and no instruction can wait for it. It need not: every request is made at an OUT, and its answer
 * is needed by a later instruction (RP §6.4). So a request stops the frame (`mbc2HostWaiting`) once the OUT is done, and
 * the Z80 goes on when the host has answered (`mbc2HostAnswer`, journaled: a replay never asks the card).
 *
 *   STORE 86h, STORE 87h, SELDISK's byte, WRITESECT's 512th byte, and a boot file.
 */

#define MBC2_SECTOR 512u
/* IOS moves a sector in pieces of this size, and finds a file's end piece by piece (IOS L1238-1262, L1836-1849) */
#define MBC2_SECTOR_PIECE 32u
#define MBC2_TRACKS 512u
#define MBC2_SECTORS 32u
#define MBC2_MAX_DISK 99u

/* Petit FatFs's results and IOS's own (RP §6.3) */
#define MBC2_ERR_NONE 0u
#define MBC2_ERR_NOT_OPENED 4u
#define MBC2_ERR_NOT_MOUNTED 5u
#define MBC2_ERR_DISK 16u
#define MBC2_ERR_TRACK 17u
#define MBC2_ERR_SECTOR 18u
#define MBC2_ERR_END_OF_FILE 19u

/* What the host is asked for (`Mbc2Card.ts`) */
#define MBC2_ASK_NOTHING 0u
#define MBC2_ASK_MOUNT 1u
#define MBC2_ASK_OPEN 2u
#define MBC2_ASK_READ 3u
#define MBC2_ASK_WRITE 4u
#define MBC2_ASK_BOOT 5u

/* A file's number (`src/common/mbc2/cardFiles.ts`): a disk by its Disk Set, a boot file by its place in the list */
#define MBC2_DISKS_PER_SET 100u
#define MBC2_BOOT_FILE_BASE 1000u
/*
 * Run under CP/M 2.2 (plan §3.6): Klive's own disk 15 (P:) of Disk Set 0, with the program, which the host answers from
 * memory. Its own number, so a host without it - a state file loaded elsewhere - gives an error, never the card's disk 15.
 */
#define MBC2_PROGRAM_DISK 15u
#define MBC2_PROGRAM_DISK_FILE (2000u + MBC2_PROGRAM_DISK)

static uint8_t mbc2DiskError = MBC2_ERR_END_OF_FILE;
static uint32_t mbc2Track;
static uint32_t mbc2Sector;

/* IOS keeps the Disk Set in its EEPROM (`mbc2-boot.c`) */
#define MBC2_DISK_SETS 6u
static uint8_t mbc2DiskSet;
/* The host has a program to run under CP/M 2.2: IOS starts Disk Set 0 whatever it keeps, with that disk P: */
static uint8_t mbc2CpmProgram;

static uint8_t mbc2CardMounted;
static uint8_t mbc2FileOpen;
static uint32_t mbc2File;
static uint32_t mbc2FileSize;
/* The sector READSECT and WRITESECT work on, a byte offset in the file */
static uint32_t mbc2FilePosition;

static uint8_t mbc2SectorBuffer[MBC2_SECTOR];

static uint8_t mbc2HostRequest;
static uint32_t mbc2HostFile;
/* The result of a request made at a STORE, which IOS would find at the first IN */
static uint8_t mbc2HostResult;
static uint32_t mbc2HostSize;

static inline uint8_t mbc2HostWaiting(void) { return mbc2HostRequest; }

static void mbc2AskHost(uint8_t request, uint32_t file) {
  mbc2HostRequest = request;
  mbc2HostFile = file;
}

static void mbc2ResetDisk(void) {
  mbc2DiskError = MBC2_ERR_END_OF_FILE;
  mbc2Track = 0u;
  mbc2Sector = 0u;
  mbc2CardMounted = 0u;
  mbc2FileOpen = 0u;
  mbc2File = 0u;
  mbc2FileSize = 0u;
  mbc2FilePosition = 0u;
  mbc2HostRequest = MBC2_ASK_NOTHING;
  mbc2HostResult = 0u;
}

static uint8_t mbc2SectorExists(void) { return mbc2Track < MBC2_TRACKS && mbc2Sector < MBC2_SECTORS; }

/* Petit FatFs answers this to anything but a mount without a card or a file */
static uint8_t mbc2FileProblem(void) {
  if (!mbc2CardMounted) return MBC2_ERR_NOT_MOUNTED;
  return mbc2FileOpen ? MBC2_ERR_NONE : MBC2_ERR_NOT_OPENED;
}

/*
 * To the chosen sector, at the first byte of a transfer. A position after the end becomes the end. With an illegal track or
 * sector and no error - SELDISK clears one - IOS does not move: the transfer goes on where the file stands.
 */
static void mbc2SeekSector(void) {
  if (mbc2DiskError != MBC2_ERR_NONE || !mbc2SectorExists()) return;
  mbc2DiskError = mbc2FileProblem();
  if (mbc2DiskError != MBC2_ERR_NONE) return;
  const uint32_t offset = ((mbc2Track << 5) | mbc2Sector) * MBC2_SECTOR;
  mbc2FilePosition = offset > mbc2FileSize ? mbc2FileSize : offset;
}

/* SELTRACK's second byte and SELSECT judge both numbers, the sector first, and overwrite any error (IOS L1148-1197) */
static void mbc2JudgeSector(void) {
  mbc2DiskError = mbc2SectorExists() ? MBC2_ERR_NONE : mbc2Sector >= MBC2_SECTORS ? MBC2_ERR_SECTOR : MBC2_ERR_TRACK;
}

static void mbc2SelectDisk(uint8_t disk) {
  if (disk > MBC2_MAX_DISK) {
    mbc2DiskError = MBC2_ERR_DISK;
  } else if (!mbc2CardMounted) {
    mbc2DiskError = MBC2_ERR_NOT_MOUNTED;
  } else {
    if (mbc2CpmProgram) mbc2AskHost(MBC2_ASK_OPEN, disk == MBC2_PROGRAM_DISK ? MBC2_PROGRAM_DISK_FILE : disk);
    else mbc2AskHost(MBC2_ASK_OPEN, mbc2DiskSet * MBC2_DISKS_PER_SET + disk);
  }
}

/* Is the piece that ends before `end` in the file? */
static void mbc2CheckPiece(uint32_t end) {
  mbc2DiskError = mbc2FileProblem();
  if (mbc2DiskError == MBC2_ERR_NONE && mbc2FilePosition + end > mbc2FileSize) mbc2DiskError = MBC2_ERR_END_OF_FILE;
}

static void mbc2WriteSectorByte(uint32_t at, uint8_t value) {
  if (at == 0u) mbc2SeekSector();
  if (mbc2DiskError != MBC2_ERR_NONE) return;
  mbc2SetLights(MBC2_LIGHT_SD, 1u);
  mbc2SectorBuffer[at & (MBC2_SECTOR - 1u)] = value;
  if ((at + 1u) % MBC2_SECTOR_PIECE != 0u) return;
  mbc2CheckPiece(at + 1u);
  if (at + 1u < MBC2_SECTOR) return;
  /* --- A sector not wholly in the file is not written at all; after an earlier error IOS never comes here, so the
   * --- operation stays (RP §6.3) */
  if (mbc2DiskError == MBC2_ERR_NONE) mbc2AskHost(MBC2_ASK_WRITE, mbc2File);
  mbc2Opcode = MBC2_OP_NONE;
}

/* The operation just stored: what it will read is fixed now, one instruction before the IN that needs it */
static void mbc2DiskStored(void) {
  mbc2SetLights(MBC2_LIGHT_SD, 0u);
  mbc2HostResult = MBC2_ERR_NONE;
  if (mbc2Opcode == MBC2_OP_SDMOUNT) {
    mbc2AskHost(MBC2_ASK_MOUNT, 0u);
  } else if (mbc2Opcode == MBC2_OP_READSECT && mbc2DiskError == MBC2_ERR_NONE && mbc2FileProblem() == MBC2_ERR_NONE) {
    mbc2SeekSector();
    if (mbc2FilePosition < mbc2FileSize) mbc2AskHost(MBC2_ASK_READ, mbc2File);
  }
}

static uint8_t mbc2ReadSectorByte(uint32_t at) {
  uint8_t value = 0u;
  if (at == 0u) {
    mbc2SeekSector();
    if (mbc2DiskError == MBC2_ERR_NONE && mbc2HostResult != MBC2_ERR_NONE) {
      /* --- After a failed read Petit FatFs has no open file */
      mbc2DiskError = mbc2HostResult;
      mbc2FileOpen = 0u;
    }
  }
  if (mbc2DiskError == MBC2_ERR_NONE) {
    if (at % MBC2_SECTOR_PIECE == 0u) mbc2CheckPiece(at + MBC2_SECTOR_PIECE);
    if (mbc2DiskError == MBC2_ERR_NONE) {
      mbc2SetLights(MBC2_LIGHT_SD, 1u);
      value = mbc2SectorBuffer[at & (MBC2_SECTOR - 1u)];
    }
  }
  if (at + 1u >= MBC2_SECTOR) {
    if (mbc2DiskError == MBC2_ERR_NONE) mbc2FilePosition += MBC2_SECTOR;
    mbc2Opcode = MBC2_OP_NONE;
  }
  if (mbc2Opcode == MBC2_OP_NONE || mbc2DiskError != MBC2_ERR_NONE) mbc2SetLights(MBC2_LIGHT_SD, 0u);
  return value;
}

/* SDMOUNT gives its result as data and leaves ERRDISK alone; no file is open after it */
static uint8_t mbc2MountCard(void) {
  mbc2CardMounted = mbc2HostResult == MBC2_ERR_NONE;
  mbc2FileOpen = 0u;
  return mbc2HostResult;
}

static void mbc2FileOpened(uint8_t error, uint32_t size) {
  mbc2FileOpen = error == MBC2_ERR_NONE;
  mbc2File = mbc2HostFile;
  mbc2FileSize = size;
  mbc2FilePosition = 0u;
}

// -----------------------------------------------------------------------------
// The host's side
// -----------------------------------------------------------------------------

uint32_t mbc2GetHostRequest(void) { return mbc2HostRequest; }
uint32_t mbc2GetHostFile(void) { return mbc2HostFile; }
uint32_t mbc2GetHostSector(void) { return mbc2FilePosition / MBC2_SECTOR; }
uint32_t mbc2SectorBufferPtr(void) { return (uint32_t)(uintptr_t)mbc2SectorBuffer; }

/*
 * The answer: a result as Petit FatFs numbers them, and a size - the file's (open) or that of the program now in the boot
 * image (boot). A sector is in the buffer already
 */
void mbc2HostAnswer(uint32_t error, uint32_t size) {
  const uint8_t request = mbc2HostRequest;
  mbc2HostRequest = MBC2_ASK_NOTHING;
  mbc2HostResult = (uint8_t)error;
  mbc2HostSize = size;
  if (request == MBC2_ASK_OPEN) {
    mbc2DiskError = (uint8_t)error;
    mbc2FileOpened((uint8_t)error, size);
  } else if (request == MBC2_ASK_WRITE) {
    mbc2SetLights(MBC2_LIGHT_SD, 0u);
    mbc2DiskError = (uint8_t)error;
    mbc2FilePosition += MBC2_SECTOR;
    if (error != MBC2_ERR_NONE) mbc2FileOpen = 0u;
  }
}

/*
 * The user changed the card. IOS keeps no file of the old one: what a program writes cannot reach the new card before the
 * program, or a RESET, mounts it. (On the board Petit FatFs would go on with the old card's numbers.)
 */
void mbc2CardChanged(void) {
  mbc2CardMounted = 0u;
  mbc2FileOpen = 0u;
}

/* What the disks stand at: the open file (FFFFFFFFh: none), its size, and track, sector, error in one word */
uint32_t mbc2GetCardMounted(void) { return mbc2CardMounted; }
uint32_t mbc2GetDiskFile(void) { return mbc2FileOpen ? mbc2File : 0xffffffffu; }
uint32_t mbc2GetDiskFileSize(void) { return mbc2FileOpen ? mbc2FileSize : 0u; }
uint32_t mbc2GetDiskState(void) {
  return (mbc2Track & 0xffffu) | (mbc2Sector << 16) | ((uint32_t)mbc2DiskError << 24);
}
