/*
 * The Z80-MBC2 memory (`dev/research/z80-mbc2/README.md` §4): 128K of RAM and nothing else.
 *
 *   8000-FFFF   physical bank 1, always (the "common" bank)
 *   0000-7FFF   the OS bank SETBANK chose: 0 -> physical 0, 1 -> physical 2, 2 -> physical 3
 *
 * `mbc2Store` holds the four physical banks in order, so the common bank sits at its CPU address and only the lower
 * half needs a base. Everything is writable; there is no hole and no protection.
 */

#define MBC2_BANK_SIZE 0x8000u

/* The OS bank the lower half shows, 0-2, and its place in the store */
static uint8_t mbc2OsBank;
static uint32_t mbc2LowBase;

/* OS bank -> store offset (IOS L1315-1334) */
static inline uint32_t mbc2BankBase(uint32_t osBank) {
  return osBank == 0u ? 0u : (osBank + 1u) * MBC2_BANK_SIZE;
}

/* SETBANK: a number above 2 changes nothing (RP §4) */
static void mbc2SelectBank(uint8_t osBank) {
  if (osBank > 2u) return;
  mbc2OsBank = osBank;
  mbc2LowBase = mbc2BankBase(osBank);
}

/* A CPU address's place in the store */
static inline uint32_t mbc2MapAddress(uint16_t address) {
  return (address & 0x8000u) ? (uint32_t)address : mbc2LowBase + address;
}

static inline uint8_t mbc2PeekMemory(uint16_t address) { return mbc2Store[mbc2MapAddress(address)]; }
static inline void mbc2PokeMemory(uint16_t address, uint8_t value) { mbc2Store[mbc2MapAddress(address)] = value; }

uint32_t mbc2ReadMemory(uint32_t address) { return mbc2PeekMemory((uint16_t)address); }
void mbc2WriteMemory(uint32_t address, uint32_t value) { mbc2PokeMemory((uint16_t)address, (uint8_t)value); }
uint32_t mbc2GetOsBank(void) { return mbc2OsBank; }
