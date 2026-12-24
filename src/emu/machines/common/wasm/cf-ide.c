/*
 * A Compact Flash card in true-IDE mode on an 8-bit bus: the eight registers of its command block, one card, LBA. It knows no
 * machine. The facts and their sources are `dev/research/rc2014/README.md` §8 (cited RP).
 *
 * The card's sectors are a file of the host's. A command that needs one sets a request; the machine stops its frame after the
 * instruction (`cfHostWaiting`), and the host answers before the next one runs (`cfHostAnswer`). So the time the host takes is
 * no machine time: the card is busy for a set time after the answer.
 *
 * The including machine defines first:
 *   - `CF_EXPORT_PREFIX`: the machine's prefix for the exports;
 *   - `CF_BUSY_TACTS()`: how long the card is busy before a sector is ready, or after it took one;
 *   - `CF_ACTIVITY(on)`: the card's activity line (DASP) changed.
 * It calls `cfAdvance` with the T-states that pass while `cfBusyTacts` is not 0.
 *
 * ASSUMED, marked here: what an empty slot and an absent second card answer; the busy time; the high byte of a word a program
 * writes in 16-bit mode. Not modelled: cylinder addressing, which gets an error, and every command RP §8 does not list.
 */

#ifndef CF_EXPORT_PREFIX
#error "Define CF_EXPORT_PREFIX before including cf-ide.c"
#endif
#define CF_JOIN2(a, b) a##b
#define CF_JOIN(a, b) CF_JOIN2(a, b)
#define CF_EXPORT(name) CF_JOIN(CF_EXPORT_PREFIX, name)

#define CF_SECTOR_SIZE 512u

/* The registers by their offset. Offsets 1 and 7 are other registers to a write: features and command */
#define CF_REG_DATA 0u
#define CF_REG_ERROR 1u
#define CF_REG_COUNT 2u
#define CF_REG_DRIVE 6u
#define CF_REG_STATUS 7u

/* Status and error bits */
#define CF_STATUS_BSY 0x80u
#define CF_STATUS_RDY 0x40u
#define CF_STATUS_FAULT 0x20u
#define CF_STATUS_DSC 0x10u
#define CF_STATUS_DRQ 0x08u
#define CF_STATUS_ERR 0x01u
#define CF_STATUS_IDLE (CF_STATUS_RDY | CF_STATUS_DSC)
#define CF_ERROR_UNCORRECTABLE 0x40u
#define CF_ERROR_NOT_FOUND 0x10u
#define CF_ERROR_ABORT 0x04u

/* What the host is asked for */
#define CF_HOST_NONE 0u
#define CF_HOST_READ 1u
#define CF_HOST_WRITE 2u

/* What the buffer is for */
#define CF_PHASE_IDLE 0u
#define CF_PHASE_READ 1u
#define CF_PHASE_WRITE 2u
#define CF_PHASE_IDENTIFY 3u

/* The card in the slot, the host's to set: its size in sectors, 0 for an empty slot, and the write protection */
static uint32_t cfSectors;
static uint8_t cfProtected;

/* Registers 2-6 as they read; 1 and 7 have a value for each direction */
static uint8_t cfTask[8];
static uint8_t cfFeatures;
static uint8_t cfError;
static uint8_t cfStatus;
static uint8_t cfEightBit;
static uint8_t cfPhase;
static uint8_t cfHostRequest;
/* T-states until BSY falls, and the status it leaves then */
static uint32_t cfBusyTacts;
static uint8_t cfNextStatus;
static uint32_t cfPosition;
static uint8_t cfBuffer[CF_SECTOR_SIZE];

static inline uint8_t cfHostWaiting(void) { return cfHostRequest; }

static uint32_t cfLba(void) {
  return cfTask[3] | ((uint32_t)cfTask[4] << 8) | ((uint32_t)cfTask[5] << 16) | ((uint32_t)(cfTask[6] & 0x0fu) << 24);
}
static void cfNextLba(void) {
  const uint32_t lba = cfLba() + 1u;
  cfTask[3] = (uint8_t)lba;
  cfTask[4] = (uint8_t)(lba >> 8);
  cfTask[5] = (uint8_t)(lba >> 16);
  cfTask[6] = (uint8_t)((cfTask[6] & 0xf0u) | ((lba >> 24) & 0x0fu));
}

static void cfFinish(uint8_t status, uint8_t error) {
  cfPhase = CF_PHASE_IDLE;
  cfStatus = status;
  cfError = error;
  cfBusyTacts = 0u;
  CF_ACTIVITY(0u);
}

/* BSY for the card's time, then `status` */
static void cfBusy(uint8_t status) {
  cfStatus = CF_STATUS_BSY;
  cfNextStatus = status;
  cfBusyTacts = CF_BUSY_TACTS();
}

static void cfAdvance(uint32_t tacts) {
  if (cfBusyTacts > tacts) {
    cfBusyTacts -= tacts;
    return;
  }
  cfBusyTacts = 0u;
  cfStatus = cfNextStatus;
  if (cfPhase == CF_PHASE_IDLE) CF_ACTIVITY(0u);
}

/* The next sector of a READ, or the first one of a WRITE */
static void cfStartSector(void) {
  cfPosition = 0u;
  if (cfLba() >= cfSectors) {
    cfFinish(CF_STATUS_IDLE | CF_STATUS_ERR, CF_ERROR_NOT_FOUND);
  } else if (cfPhase == CF_PHASE_READ) {
    cfStatus = CF_STATUS_BSY;
    cfHostRequest = CF_HOST_READ;
  } else {
    /* --- DRQ comes first: the card waits for the bytes (RP §8) */
    cfStatus = CF_STATUS_IDLE | CF_STATUS_DRQ;
  }
}

/* A sector is through: the count falls, and the address moves on only when another one follows (RP §8) */
static uint8_t cfSectorDone(void) {
  if (--cfTask[CF_REG_COUNT] == 0u) return 1u;
  cfNextLba();
  return 0u;
}

static void cfPutWord(uint32_t word, uint32_t value) {
  cfBuffer[word * 2u] = (uint8_t)value;
  cfBuffer[word * 2u + 1u] = (uint8_t)(value >> 8);
}
/* A text of `words` words, two characters in each, the first in the high byte */
static void cfPutText(uint32_t word, uint32_t words, const char *text) {
  for (uint32_t i = 0u; i < words; i++) {
    const char first = *text ? *text++ : ' ';
    const char second = *text ? *text++ : ' ';
    cfPutWord(word + i, ((uint32_t)(uint8_t)first << 8) | (uint8_t)second);
  }
}

/* The words RP §8 names, a name, and the cylinders, heads and sectors of a made-up geometry, which nothing here uses */
static void cfFillIdentity(void) {
  const uint32_t cylinders = cfSectors / (16u * 63u);
  for (uint32_t i = 0u; i < CF_SECTOR_SIZE; i++) cfBuffer[i] = 0u;
  cfPutWord(0u, 0x848au);
  cfPutWord(1u, cylinders > 0xffffu ? 0xffffu : cylinders);
  cfPutWord(3u, 16u);
  cfPutWord(6u, 63u);
  cfPutWord(7u, cfSectors >> 16);
  cfPutWord(8u, cfSectors & 0xffffu);
  cfPutText(10u, 10u, "KLIVE0001");
  cfPutText(23u, 4u, "1.0");
  cfPutText(27u, 20u, "Klive Compact Flash");
  cfPutWord(49u, 0x0200u);
  cfPutWord(60u, cfSectors & 0xffffu);
  cfPutWord(61u, cfSectors >> 16);
  /* --- RomWBW takes this bit for "Compact Flash" */
  cfPutWord(83u, 0x4004u);
}

static void cfCommand(uint8_t command) {
  cfError = 0u;
  switch (command) {
    case 0x20u: /* READ SECTORS */
    case 0x30u: /* WRITE SECTORS */
      if (!(cfTask[CF_REG_DRIVE] & 0x40u)) break;
      cfPhase = command == 0x20u ? CF_PHASE_READ : CF_PHASE_WRITE;
      CF_ACTIVITY(1u);
      cfStartSector();
      return;
    case 0xecu: /* IDENTIFY goes like a read of one sector */
      cfFillIdentity();
      cfPosition = 0u;
      cfPhase = CF_PHASE_IDENTIFY;
      CF_ACTIVITY(1u);
      cfBusy(CF_STATUS_IDLE | CF_STATUS_DRQ);
      return;
    case 0xefu: /* SET FEATURES: 8-bit transfers on or off, and nothing else */
      if (cfFeatures != 0x01u && cfFeatures != 0x81u) break;
      cfEightBit = cfFeatures == 0x01u;
      cfFinish(CF_STATUS_IDLE, 0u);
      return;
    case 0x90u: /* The self-diagnosis: 01h says no error, and ERR stays off */
      cfFinish(CF_STATUS_IDLE, 0x01u);
      return;
    default:
      break;
  }
  cfFinish(CF_STATUS_IDLE | CF_STATUS_ERR, CF_ERROR_ABORT);
}

/* The data register: a byte of the sector; in 16-bit mode the low byte of a word, whose high byte the bus does not carry */
static uint8_t cfReadData(void) {
  if (!(cfStatus & CF_STATUS_DRQ) || cfPhase == CF_PHASE_WRITE) return 0xffu;
  const uint8_t value = cfBuffer[cfPosition];
  cfPosition += cfEightBit ? 1u : 2u;
  if (cfPosition >= CF_SECTOR_SIZE) {
    if (cfPhase == CF_PHASE_IDENTIFY || cfSectorDone()) {
      cfFinish(CF_STATUS_IDLE, 0u);
    } else {
      cfStartSector();
    }
  }
  return value;
}

static void cfWriteData(uint8_t value) {
  if (!(cfStatus & CF_STATUS_DRQ) || cfPhase != CF_PHASE_WRITE) return;
  cfBuffer[cfPosition] = value;
  /* --- ASSUMED: FFh from the half of the bus nothing drives */
  if (!cfEightBit) cfBuffer[cfPosition + 1u] = 0xffu;
  cfPosition += cfEightBit ? 1u : 2u;
  if (cfPosition >= CF_SECTOR_SIZE) {
    cfStatus = CF_STATUS_BSY;
    cfHostRequest = CF_HOST_WRITE;
  }
}

/* What a read shows, without what it does. ASSUMED: FFh from an empty slot, 00h from the status and error of a card that is
   not there as the second one; the other registers are the ones the first card took (RP §12, Q11) */
static uint8_t cfPeekRegister(uint32_t offset) {
  if (!cfSectors) return 0xffu;
  const uint8_t second = cfTask[CF_REG_DRIVE] & 0x10u;
  switch (offset) {
    case CF_REG_DATA:
      return !second && (cfStatus & CF_STATUS_DRQ) && cfPhase != CF_PHASE_WRITE ? cfBuffer[cfPosition] : 0xffu;
    case CF_REG_ERROR:
      return second ? 0u : cfError;
    case CF_REG_STATUS:
      return second ? 0u : cfStatus;
    default:
      return cfTask[offset];
  }
}

static uint8_t cfReadRegister(uint32_t offset) {
  if (offset == CF_REG_DATA && cfSectors && !(cfTask[CF_REG_DRIVE] & 0x10u)) return cfReadData();
  return cfPeekRegister(offset);
}

static void cfWriteRegister(uint32_t offset, uint8_t value) {
  /* --- A busy card takes nothing */
  if (!cfSectors || (cfStatus & CF_STATUS_BSY)) return;
  const uint8_t second = cfTask[CF_REG_DRIVE] & 0x10u;
  switch (offset) {
    case CF_REG_DATA:
      if (!second) cfWriteData(value);
      break;
    case CF_REG_ERROR:
      cfFeatures = value;
      break;
    case CF_REG_STATUS:
      if (!second) cfCommand(value);
      break;
    default:
      cfTask[offset] = value;
      break;
  }
}

/* Power-on and RESET: 16-bit transfers (RP §8). The registers have ATA's signature of a card that is ready. A request the
   host is at work on is forgotten, and so is its answer */
static void cfReset(void) {
  for (uint32_t i = 0u; i < 8u; i++) cfTask[i] = 0u;
  cfTask[CF_REG_COUNT] = 1u;
  cfTask[3] = 1u;
  cfFeatures = 0u;
  cfEightBit = 0u;
  cfPosition = 0u;
  cfHostRequest = CF_HOST_NONE;
  cfFinish(CF_STATUS_IDLE, 0x01u);
}

// -----------------------------------------------------------------------------
// The host's half
// -----------------------------------------------------------------------------

/* The card in the slot: its sectors, 0 for none. Set before power-on */
void CF_EXPORT(CfSetCard)(uint32_t sectors, uint32_t isProtected) {
  cfSectors = sectors;
  cfProtected = isProtected ? 1u : 0u;
}
uint32_t CF_EXPORT(CfGetSectors)(void) { return cfSectors; }
uint32_t CF_EXPORT(CfGetProtected)(void) { return cfProtected; }

uint32_t CF_EXPORT(CfGetHostRequest)(void) { return cfHostRequest; }
uint32_t CF_EXPORT(CfGetHostSector)(void) { return cfLba(); }
uint32_t CF_EXPORT(CfBufferPtr)(void) { return (uint32_t)(uintptr_t)cfBuffer; }

/*
 * The host has filled the buffer, or stored it. A sector that cannot be read is an uncorrectable error; one that cannot be
 * stored, on a protected card too, is a write fault, after the card took its bytes: a program that waits for DRQ goes on
 */
void CF_EXPORT(CfHostAnswer)(uint32_t ok) {
  const uint8_t request = cfHostRequest;
  cfHostRequest = CF_HOST_NONE;
  if (request == CF_HOST_READ) {
    if (ok) cfBusy(CF_STATUS_IDLE | CF_STATUS_DRQ);
    else cfFinish(CF_STATUS_IDLE | CF_STATUS_ERR, CF_ERROR_UNCORRECTABLE);
  } else if (request == CF_HOST_WRITE) {
    if (!ok) {
      cfFinish(CF_STATUS_IDLE | CF_STATUS_FAULT | CF_STATUS_ERR, CF_ERROR_ABORT);
    } else if (cfSectorDone()) {
      cfPhase = CF_PHASE_IDLE;
      cfBusy(CF_STATUS_IDLE);
    } else {
      cfStartSector();
      if (cfPhase == CF_PHASE_WRITE) cfBusy(CF_STATUS_IDLE | CF_STATUS_DRQ);
    }
  }
}

/* A register as the panels show it: 0-7 as a read, 8 the features, 9 whether transfers are 8-bit, 10 the place in the buffer */
uint32_t CF_EXPORT(CfGetRegister)(uint32_t index) {
  switch (index) {
    case 8u: return cfFeatures;
    case 9u: return cfEightBit;
    case 10u: return cfPosition;
    default: return cfPeekRegister(index & 7u);
  }
}
