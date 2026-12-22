/*
 * The C64's cartridge port (`dev/plans/commodore/C64.md` §8, IDE_INTEGRATION.md step 7n, D-7.3 and D-7.17): the
 * cartridge drives /GAME and /EXROM (the PLA's modes, `c64-memory.c`), answers ROML ($8000-$9FFF), ROMH ($A000 or,
 * in Ultimax, $E000) and the I/O1/I/O2 pages ($DE00-$DFFF). Klive's own code, written from
 * `dev/research/commodore/C64_SYSTEM.md` §5 (cited as C64 §n). Part of `c64.c`'s translation unit.
 *
 * The types (C64 §5.3, §5.4):
 *   - normal: 8K (EXROM low), 16K (both low) or Ultimax (GAME low), the lines the CRT header gives;
 *   - Ocean type 1: 8K banks selected by a write to I/O1 (the low 6 bits); one flat ROM seen at ROML and, in 16K
 *     mode, at ROMH too (a 256K cartridge's banks 16-31 are the ones its program reads at $A000);
 *   - Magic Desk / Domark / HES Australia: 8K banks at ROML, an I/O1 write's low 7 bits; bit 7 switches the
 *     cartridge off (EXROM high);
 *   - EasyFlash: a bank register and a control register, mirrored across I/O1 (address bit 1 picks
 *     the control register), ROML and ROMH per bank, 256 bytes of RAM in I/O2. The control register: bit 2 (M)
 *     gives GAME to bit 0 (G, 1 = GAME low), else the boot jumper holds GAME low; bit 1 (X) = 1 pulls EXROM low.
 *     After a reset both registers are 0: Ultimax, the cartridge boots from ROMH bank 0. ROML and ROMH are two
 *     flash chips (`am29f040.c`); the CPU's writes reach them in Ultimax mode only, where nothing else answers at
 *     $8000 and $E000 (C64 §5.7). The chips have no reset pin: RESET leaves their work going, power-on ends it.
 *
 * The host writes the CHIP packets in, ROML's banks and ROMH's banks apart (an Ocean cartridge's flat in ROML). They
 * are machine state, as drive 8's disk is, for the program can write an EasyFlash: a state file and a keyframe carry
 * the cartridge. The banks written since the host last took them are dirty (`c64CartIsDirty`). The lines and the
 * registers come back at power-on and at RESET (the port carries /RESET).
 */

#include "../../../common/wasm/am29f040.c"

#define C64_CART_NONE 0
#define C64_CART_NORMAL 1
#define C64_CART_OCEAN 2
#define C64_CART_MAGIC_DESK 3
#define C64_CART_EASYFLASH 4

#define C64_CART_BANK_SIZE 0x2000u
#define C64_CART_ROML_BANKS 128u
#define C64_CART_ROMH_BANKS 64u

/* The cartridge's ROM or flash: ROML's banks, ROMH's banks */
static uint8_t c64CartRomL[C64_CART_ROML_BANKS * C64_CART_BANK_SIZE];
static uint8_t c64CartRomH[C64_CART_ROMH_BANKS * C64_CART_BANK_SIZE];

typedef struct {
  uint8_t type;
  /* The lines a normal or Ocean cartridge holds (the CRT header's; 1 = high, inactive) */
  uint8_t exrom;
  uint8_t game;
  /* The bank register, masked to the banks the cartridge has (a power of two, minus one) */
  uint8_t bank;
  uint8_t bankMask;
  /* EasyFlash's control register ($DE02) */
  uint8_t control;
  /* Magic Desk: bit 7 of the last write, the cartridge off */
  uint8_t off;
  /* EasyFlash's RAM in I/O2 */
  uint8_t ram[256];
} C64Cart;

static C64Cart c64Cart;

/* --- EasyFlash's chips: 0 ROML, 1 ROMH; the banks written since the host took them, and a count of the writes */
static Am29f040 c64CartFlash[2];
static uint8_t c64CartDirty[2][C64_CART_ROMH_BANKS];
static uint32_t c64CartWrites;

static inline uint8_t *c64CartFlashData(uint32_t chip) { return chip ? c64CartRomH : c64CartRomL; }

static inline uint32_t c64CartFlashAddress(uint16_t address) {
  return (uint32_t)(c64Cart.bank & 0x3Fu) * C64_CART_BANK_SIZE + (address & 0x1FFFu);
}

static void c64CartFlashErase(uint32_t chip, uint8_t sectors) {
  uint8_t *data = c64CartFlashData(chip);
  for (uint32_t sector = 0; sector < 8u; sector++) {
    if (!((sectors >> sector) & 1u)) continue;
    for (uint32_t i = 0; i < AM29F_SECTOR_SIZE; i++) data[sector * AM29F_SECTOR_SIZE + i] = 0xFF;
    for (uint32_t bank = 0; bank < 8u; bank++) c64CartDirty[chip][sector * 8u + bank] = 1;
    c64CartWrites++;
  }
}

static inline void c64CartFlashAdvance(uint32_t chip) {
  if (!c64CartFlash[chip].op) return;
  const uint8_t erased = am29fAdvance(&c64CartFlash[chip], c64GlueClock);
  if (erased) c64CartFlashErase(chip, erased);
}

/* At each frame's end: an erase whose time-out nobody watches still begins and ends */
static inline void c64CartFrame(void) {
  c64CartFlashAdvance(0);
  c64CartFlashAdvance(1);
}

/* A flash chip's byte without the read's effects: the VIC's fetches and the debugger's peeks */
static uint8_t c64CartFlashPeek(uint32_t chip, uint16_t address) {
  const uint32_t at = c64CartFlashAddress(address);
  const uint8_t data = c64CartFlashData(chip)[at];
  if (!am29fActive(&c64CartFlash[chip])) return data;
  Am29f040 copy = c64CartFlash[chip];
  const uint8_t erased = am29fAdvance(&copy, c64GlueClock);
  return am29fValue(&copy, at, ((erased >> (at / AM29F_SECTOR_SIZE)) & 1u) ? 0xFF : data);
}

/* The CPU's read of a flash chip */
static inline uint8_t c64CartFlashRead(uint32_t chip, uint16_t address) {
  const uint32_t at = c64CartFlashAddress(address);
  Am29f040 *c = &c64CartFlash[chip];
  if (!am29fActive(c)) return c64CartFlashData(chip)[at];
  c64CartFlashAdvance(chip);
  const uint8_t value = am29fValue(c, at, c64CartFlashData(chip)[at]);
  am29fAfterRead(c);
  return value;
}

/* The CPU's write to ROML or ROMH in Ultimax mode */
static void c64CartWriteRom(uint32_t chip, uint16_t address, uint8_t value) {
  if (c64Cart.type != C64_CART_EASYFLASH) return;
  c64CartFlashAdvance(chip);
  const uint32_t at = c64CartFlashAddress(address);
  uint8_t *data = c64CartFlashData(chip) + at;
  const Am29fEffect effect = am29fWrite(&c64CartFlash[chip], at, value, *data, c64GlueClock);
  if (effect.erase) c64CartFlashErase(chip, effect.erase);
  if (effect.program) {
    *data &= value;
    c64CartDirty[chip][at / C64_CART_BANK_SIZE] = 1;
    c64CartWrites++;
  }
}

/* GAME and EXROM from the cartridge's state, then the PLA's maps */
static void c64CartApplyLines(void) {
  uint8_t game = 1;
  uint8_t exrom = 1;
  switch (c64Cart.type) {
    case C64_CART_NORMAL:
    case C64_CART_OCEAN:
      game = c64Cart.game;
      exrom = c64Cart.exrom;
      break;
    case C64_CART_MAGIC_DESK:
      exrom = c64Cart.off;
      break;
    case C64_CART_EASYFLASH:
      exrom = (c64Cart.control & 0x02u) ? 0u : 1u;
      game = (c64Cart.control & 0x04u) ? ((c64Cart.control & 0x01u) ? 0u : 1u) : 0u;
      break;
    default:
      break;
  }
  c64Game = game;
  c64Exrom = exrom;
  c64RebuildMap();
}

/* Power-on alone: the flash chips are ready to be read */
static void c64CartPowerOn(void) {
  am29fPowerOn(&c64CartFlash[0]);
  am29fPowerOn(&c64CartFlash[1]);
}

/* Power-on and RESET: the registers cleared, the lines as the cartridge starts */
static void c64CartReset(void) {
  c64Cart.bank = 0;
  c64Cart.control = 0;
  c64Cart.off = 0;
  c64CartApplyLines();
}

/* (EasyFlash: as the VIC and the debugger see it; the CPU's own reads are `c64CartCpuReadRomL` and `-H`) */
static inline uint8_t c64CartReadRomL(uint16_t address) {
  if (c64Cart.type == C64_CART_EASYFLASH) return c64CartFlashPeek(0, address);
  const uint32_t bank = c64Cart.type == C64_CART_NORMAL ? 0u : c64Cart.bank;
  return c64CartRomL[bank * C64_CART_BANK_SIZE + (address & 0x1FFFu)];
}

static inline uint8_t c64CartReadRomH(uint16_t address) {
  switch (c64Cart.type) {
    case C64_CART_OCEAN:
      return c64CartRomL[(uint32_t)c64Cart.bank * C64_CART_BANK_SIZE + (address & 0x1FFFu)];
    case C64_CART_EASYFLASH:
      return c64CartFlashPeek(1, address);
    case C64_CART_NORMAL:
      return c64CartRomH[address & 0x1FFFu];
    default:
      return c64Vic.lastPhi1;
  }
}

static inline uint8_t c64CartCpuReadRomL(uint16_t address) {
  return c64Cart.type == C64_CART_EASYFLASH ? c64CartFlashRead(0, address) : c64CartReadRomL(address);
}

static inline uint8_t c64CartCpuReadRomH(uint16_t address) {
  return c64Cart.type == C64_CART_EASYFLASH ? c64CartFlashRead(1, address) : c64CartReadRomH(address);
}

/* The VIC in Ultimax mode: its fetches at $3000-$3FFF of each bank read ROMH (C64 §2.3) */
static inline uint8_t c64CartVicRomH(uint16_t address) {
  return c64CartReadRomH((uint16_t)(0x1000u | (address & 0x0FFFu)));
}

/* I/O1 ($DE00-$DEFF) and I/O2 ($DF00-$DFFF): without a cartridge that answers, the open bus (C64 §2.4) */
static inline uint8_t c64CartIoRead(uint16_t address) {
  if (c64Cart.type == C64_CART_EASYFLASH && address >= 0xDF00u) return c64Cart.ram[address & 0xFFu];
  return c64Vic.lastPhi1;
}

static inline void c64CartIoWrite(uint16_t address, uint8_t value) {
  const uint8_t io1 = (uint8_t)(address < 0xDF00u);
  switch (c64Cart.type) {
    case C64_CART_OCEAN:
      if (io1) c64Cart.bank = (uint8_t)(value & 0x3Fu & c64Cart.bankMask);
      break;
    case C64_CART_MAGIC_DESK:
      if (io1) {
        c64Cart.bank = (uint8_t)(value & 0x7Fu & c64Cart.bankMask);
        c64Cart.off = (uint8_t)(value >> 7);
        c64CartApplyLines();
      }
      break;
    case C64_CART_EASYFLASH:
      if (!io1) {
        c64Cart.ram[address & 0xFFu] = value;
      } else if (address & 0x02u) {
        c64Cart.control = (uint8_t)(value & 0x87u);
        c64CartApplyLines();
      } else {
        c64Cart.bank = (uint8_t)(value & 0x3Fu & c64Cart.bankMask);
      }
      break;
    default:
      break;
  }
}

/* --- The host's side */

uint32_t c64CartRomLPtr(void) { return (uint32_t)(uintptr_t)c64CartRomL; }
uint32_t c64CartRomHPtr(void) { return (uint32_t)(uintptr_t)c64CartRomH; }
uint32_t c64CartGetRomLBanks(void) { return C64_CART_ROML_BANKS; }
uint32_t c64CartGetRomHBanks(void) { return C64_CART_ROMH_BANKS; }

/* --- An EasyFlash's written banks: bit 6 of the index picks ROMH, the low 6 bits the bank */
uint32_t c64CartIsDirty(uint32_t index) { return c64CartDirty[(index >> 6) & 1u][index & 0x3Fu]; }
/* Counts the writes that changed the flash: the host waits until it stands still */
uint32_t c64CartGetWrites(void) { return c64CartWrites; }
/* The host has taken the written banks */
void c64CartClearDirty(void) {
  for (uint32_t i = 0; i < C64_CART_ROMH_BANKS; i++) c64CartDirty[0][i] = c64CartDirty[1][i] = 0;
}

/*
 * A cartridge in the port, its ROM already written in: its type (`C64_CART_*`), the lines a normal or Ocean
 * cartridge holds (the CRT header's EXROM and GAME bytes: 0 = low, active) and its number of banks. The host
 * power-cycles the machine after it (D-7.17); the registers start cleared, the EasyFlash RAM empty. An EasyFlash
 * has all its 64 banks, whatever the file holds.
 */
void c64CartInsert(uint32_t type, uint32_t exrom, uint32_t game, uint32_t banks) {
  uint32_t mask = 1u;
  while (mask < banks && mask < C64_CART_ROML_BANKS) mask <<= 1;
  c64Cart.type = (uint8_t)(type <= C64_CART_EASYFLASH ? type : C64_CART_NONE);
  c64Cart.exrom = (uint8_t)(exrom != 0);
  c64Cart.game = (uint8_t)(game != 0);
  c64Cart.bankMask = (uint8_t)(mask - 1u);
  if (c64Cart.type == C64_CART_EASYFLASH) c64Cart.bankMask = 0x3F;
  for (uint32_t i = 0; i < 256u; i++) c64Cart.ram[i] = 0;
  c64CartClearDirty();
  c64CartPowerOn();
  c64CartReset();
}

/* The port empty again (the host power-cycles the machine after it); the ROM's bytes are left as they are */
void c64CartRemove(void) {
  c64Cart.type = C64_CART_NONE;
  c64CartClearDirty();
  c64CartPowerOn();
  c64CartReset();
}

uint32_t c64CartGetType(void) { return c64Cart.type; }
uint32_t c64CartGetBank(void) { return c64Cart.bank; }
uint32_t c64CartGetControl(void) { return c64Cart.control; }
/* The lines as the PLA sees them: bit 0 GAME, bit 1 EXROM (1 = high) */
uint32_t c64CartGetLines(void) { return (uint32_t)(c64Game | (c64Exrom << 1)); }
