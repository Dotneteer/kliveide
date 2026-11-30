/*
 * The C64's memory (`dev/plans/commodore/C64.md` §3): RAM, the ROMs, colour RAM, the PLA's banking, the
 * I/O area and the open bus. Klive's own code, written from `dev/research/commodore/C64_SYSTEM.md` §2
 * (cited as C64 §n). Part of `c64.c`'s translation unit; it reads the machine's globals.
 */

/* --- What a 4K page reads (C64 §2.2) */
#define C64_MAP_RAM 0
#define C64_MAP_BASIC 1
#define C64_MAP_KERNAL 2
#define C64_MAP_CHAR 3
#define C64_MAP_IO 4
#define C64_MAP_ROML 5
#define C64_MAP_ROMH 6
#define C64_MAP_OPEN 7

static uint8_t c64Ram[65536];
static uint8_t c64Basic[8192];
static uint8_t c64Kernal[8192];
static uint8_t c64Chargen[4096];
static uint8_t c64ColorRam[1024];

/* The read map per 4K page, and whether a write reaches the RAM there */
static uint8_t c64ReadMap[16];
static uint8_t c64WriteRam[16];

/* The cartridge lines, 1 = high (inactive); no cartridge until Phase 7 */
static uint8_t c64Game = 1;
static uint8_t c64Exrom = 1;

/*
 * The RAM power-on pattern (C64.md §10 Q3, C64 §2.7): blocks of 64 bytes alternating $00 and $FF, the
 * pattern most often reported for real machines. Provisional: Q3 settles it against VICE's default on
 * Klive's tests.
 */
static void c64InitRam(void) {
  for (uint32_t i = 0; i < 65536u; i++) c64Ram[i] = (i & 0x40u) ? 0xFF : 0x00;
  for (uint32_t i = 0; i < 1024u; i++) c64ColorRam[i] = 0;
}

/*
 * Rebuilds the maps from LORAM, HIRAM, CHAREN (the CPU port's pin levels: an input bit reads high
 * through its pull-up) and GAME/EXROM, by the rules of C64 §2.2's 32-mode table
 */
static void c64RebuildMap(void) {
  const uint8_t port = (uint8_t)(c64Cpu.portData | (uint8_t)~c64Cpu.portDdr);
  const uint8_t lo = port & 1u;
  const uint8_t hi = (port >> 1) & 1u;
  const uint8_t ch = (port >> 2) & 1u;
  for (int i = 0; i < 16; i++) {
    c64ReadMap[i] = C64_MAP_RAM;
    c64WriteRam[i] = 1;
  }
  if (!c64Game && c64Exrom) {
    /* Ultimax (C64 §2.3): RAM at $0000-$0FFF only, ROML, I/O, ROMH, the rest unmapped */
    for (int i = 1; i < 16; i++) {
      c64ReadMap[i] = C64_MAP_OPEN;
      c64WriteRam[i] = 0;
    }
    c64ReadMap[0x8] = c64ReadMap[0x9] = C64_MAP_ROML;
    c64ReadMap[0xD] = C64_MAP_IO;
    c64ReadMap[0xE] = c64ReadMap[0xF] = C64_MAP_ROMH;
    return;
  }
  if (lo && hi && !c64Exrom) c64ReadMap[0x8] = c64ReadMap[0x9] = C64_MAP_ROML;
  if (c64Game && lo && hi) c64ReadMap[0xA] = c64ReadMap[0xB] = C64_MAP_BASIC;
  if (!c64Game && hi) c64ReadMap[0xA] = c64ReadMap[0xB] = C64_MAP_ROMH;
  if (lo || hi) {
    if (ch) {
      c64ReadMap[0xD] = C64_MAP_IO;
      c64WriteRam[0xD] = 0;
    } else if (c64Game || hi) {
      c64ReadMap[0xD] = C64_MAP_CHAR;
    }
  }
  if (hi) c64ReadMap[0xE] = c64ReadMap[0xF] = C64_MAP_KERNAL;
}

/* --- The VIC's view (VIC-II §8): the bank from CIA2 PA0-PA1 (inverted), the character ROM at $1000 of
   --- banks 0 and 2, colour RAM on its own data lines */
static inline uint16_t c64VicBankBase(void) {
  return (uint16_t)(((uint8_t)~cia6526DrivenA(&c64Cia2) & 3u) << 14);
}

static inline uint8_t vic2Fetch(uint16_t address) {
  const uint16_t base = c64VicBankBase();
  if ((address & 0x3000u) == 0x1000u && (base & 0x4000u) == 0) return c64Chargen[address & 0x0FFFu];
  return c64Ram[base | (address & 0x3FFFu)];
}

/* Whether a VIC address reads the character ROM (the 6569's fetch magic needs it) */
static inline uint8_t vic2IsCharRom(uint16_t address) {
  return (uint8_t)((address & 0x3000u) == 0x1000u && (c64VicBankBase() & 0x4000u) == 0);
}

static inline uint8_t vic2ColorNibble(uint16_t index) { return (uint8_t)(c64ColorRam[index & 0x3FFu] & 0x0F); }
