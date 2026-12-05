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
 *   - EasyFlash, read only: a bank register and a control register, mirrored across I/O1 (address bit 1 picks
 *     the control register), ROML and ROMH per bank, 256 bytes of RAM in I/O2. The control register: bit 2 (M)
 *     gives GAME to bit 0 (G, 1 = GAME low), else the boot jumper holds GAME low; bit 1 (X) = 1 pulls EXROM low.
 *     After a reset both registers are 0: Ultimax, the cartridge boots from ROMH bank 0.
 *
 * The ROM is the host's medium (volatile, as a disk's file and the Datasette's tape): the host writes the CHIP
 * packets in, ROML's banks and ROMH's banks apart (an Ocean cartridge's flat in ROML), and the registers are
 * machine state. The lines and the registers come back at power-on and at RESET (the port carries /RESET).
 */

#define C64_CART_NONE 0
#define C64_CART_NORMAL 1
#define C64_CART_OCEAN 2
#define C64_CART_MAGIC_DESK 3
#define C64_CART_EASYFLASH 4

#define C64_CART_BANK_SIZE 0x2000u
#define C64_CART_ROML_BANKS 128u
#define C64_CART_ROMH_BANKS 64u

/* The cartridge's ROM: ROML's banks, ROMH's banks (the host's medium) */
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

/* Power-on and RESET: the registers cleared, the lines as the cartridge starts */
static void c64CartReset(void) {
  c64Cart.bank = 0;
  c64Cart.control = 0;
  c64Cart.off = 0;
  c64CartApplyLines();
}

static inline uint8_t c64CartReadRomL(uint16_t address) {
  const uint32_t bank = c64Cart.type == C64_CART_NORMAL ? 0u : c64Cart.bank;
  return c64CartRomL[bank * C64_CART_BANK_SIZE + (address & 0x1FFFu)];
}

static inline uint8_t c64CartReadRomH(uint16_t address) {
  switch (c64Cart.type) {
    case C64_CART_OCEAN:
      return c64CartRomL[(uint32_t)c64Cart.bank * C64_CART_BANK_SIZE + (address & 0x1FFFu)];
    case C64_CART_EASYFLASH:
      return c64CartRomH[(uint32_t)(c64Cart.bank & 0x3Fu) * C64_CART_BANK_SIZE + (address & 0x1FFFu)];
    case C64_CART_NORMAL:
      return c64CartRomH[address & 0x1FFFu];
    default:
      return c64Vic.lastPhi1;
  }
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

/*
 * A cartridge in the port, its ROM already written in: its type (`C64_CART_*`), the lines a normal or Ocean
 * cartridge holds (the CRT header's EXROM and GAME bytes: 0 = low, active) and its number of banks. The host
 * power-cycles the machine after it (D-7.17); the registers start cleared, the EasyFlash RAM empty.
 */
void c64CartInsert(uint32_t type, uint32_t exrom, uint32_t game, uint32_t banks) {
  uint32_t mask = 1u;
  while (mask < banks && mask < C64_CART_ROML_BANKS) mask <<= 1;
  c64Cart.type = (uint8_t)(type <= C64_CART_EASYFLASH ? type : C64_CART_NONE);
  c64Cart.exrom = (uint8_t)(exrom != 0);
  c64Cart.game = (uint8_t)(game != 0);
  c64Cart.bankMask = (uint8_t)(mask - 1u);
  for (uint32_t i = 0; i < 256u; i++) c64Cart.ram[i] = 0;
  c64CartReset();
}

/* The port empty again (the host power-cycles the machine after it); the ROM's bytes are left as they are */
void c64CartRemove(void) {
  c64Cart.type = C64_CART_NONE;
  c64CartReset();
}

uint32_t c64CartGetType(void) { return c64Cart.type; }
uint32_t c64CartGetBank(void) { return c64Cart.bank; }
uint32_t c64CartGetControl(void) { return c64Cart.control; }
/* The lines as the PLA sees them: bit 0 GAME, bit 1 EXROM (1 = high) */
uint32_t c64CartGetLines(void) { return (uint32_t)(c64Game | (c64Exrom << 1)); }
