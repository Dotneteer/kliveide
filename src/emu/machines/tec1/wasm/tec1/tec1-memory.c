/*
 * The TEC-1 memory map (`dev/research/tec-1/README.md` §4; plan §2.2). A 74LS138 decodes A11-A13 with /MREQ
 * (TE10 p67): Y0 the ROM, Y1 the RAM, Y2 the expansion socket, Y3-Y7 spare.
 *
 *   TEC-1 to 1D              TEC-1F, 8K mode
 *   0000-07FF  ROM           0000-1FFF  ROM (8K)
 *   0800-0FFF  RAM (6116)    2000-3FFF  RAM (8K)
 *   1000-17FF  expansion     4000-FFFF  nothing
 *   1800-37FF  nothing
 *   3800-3FFF  the utilities ROM, if loaded (Y7)
 *   4000-FFFF  a mirror of 0000-3FFF on the TEC-1 to 1B (A14 and A15 are not decoded); nothing from the 1B Rev.1
 *
 * The store, `tec1Store`, holds the ROM area at 0000-1FFF (the 2716 at 0000, the 2732 at 0000-0FFF, the 1F's 8K,
 * the utilities ROM at 1800-1FFF) and the RAM area at 2000-3FFF (the 6116 at 2000, the expansion RAM at 2800, the
 * 1F's 8K). On the 2732 the MON SELECT switch drives A11. Reads where nothing answers return the open bus;
 * writes to the ROM are ignored (the board's ROM fights the bus, with no lasting effect: RP §4).
 */

#define TEC1_STORE_ROM 0x0000u
#define TEC1_STORE_UTIL 0x1800u
#define TEC1_STORE_RAM 0x2000u
#define TEC1_STORE_EXP 0x2800u

/* A CPU address's place in the store, or -1 for nothing; `write` maps writes (ROMs take none) */
static int32_t tec1MapAddress(uint16_t address, uint8_t write) {
  uint32_t a = address;
  if (tec1Memory8k) {
    if (a < 0x2000u) return write ? -1 : (int32_t)(TEC1_STORE_ROM + a);
    if (a < 0x4000u) return (int32_t)(TEC1_STORE_RAM + (a - 0x2000u));
    return -1;
  }
  if (a >= 0x4000u) {
    if (!tec1Mirror16k) return -1;
    a &= 0x3fffu;
  }
  switch (a >> 11) {
    case 0u: {
      if (write) return -1;
      uint32_t half = tec1Socket == TEC1_SOCKET_2732 && tec1MonSelect ? 0x0800u : 0u;
      return (int32_t)(TEC1_STORE_ROM + half + (a & 0x07ffu));
    }
    case 1u:
      return (int32_t)(TEC1_STORE_RAM + (a & 0x07ffu));
    case 2u:
      return tec1ExpansionRam ? (int32_t)(TEC1_STORE_EXP + (a & 0x07ffu)) : -1;
    case 7u:
      return tec1UtilitiesRom && !write ? (int32_t)(TEC1_STORE_UTIL + (a & 0x07ffu)) : -1;
    default:
      return -1;
  }
}

/*
 * The map above as two tables of 2K pages, rebuilt whenever the board or MON SELECT changes: the CPU's
 * reads and writes are inlined into every instruction, so they must stay a lookup. Every mapping is 2K
 * aligned, so a page's base plus the low 11 bits is the place in the store.
 */
static int32_t tec1ReadPages[32];
static int32_t tec1WritePages[32];

static void tec1RebuildPages(void) {
  for (uint32_t page = 0u; page < 32u; page++) {
    uint16_t address = (uint16_t)(page << 11);
    tec1ReadPages[page] = tec1MapAddress(address, 0u);
    tec1WritePages[page] = tec1MapAddress(address, 1u);
  }
}

static inline uint8_t tec1PeekMemory(uint16_t address) {
  int32_t base = tec1ReadPages[address >> 11];
  return base < 0 ? tec1OpenBus() : tec1Store[base + (address & 0x07ffu)];
}

static uint8_t tec1CpuReadMemory(uint16_t address) { return tec1PeekMemory(address); }

static void tec1CpuWriteMemory(uint16_t address, uint8_t value) {
  int32_t base = tec1WritePages[address >> 11];
  if (base >= 0) tec1Store[base + (address & 0x07ffu)] = value;
}

/* The IDE's writes: RAM as the CPU writes it, and the ROM too (the memory editor may patch it) */
static void tec1PokeMemory(uint16_t address, uint8_t value) {
  int32_t base = tec1ReadPages[address >> 11];
  if (base >= 0) tec1Store[base + (address & 0x07ffu)] = value;
}

/* Side-effect-free reads and writes for the IDE */
uint32_t tec1ReadMemory(uint32_t address) { return tec1PeekMemory((uint16_t)address); }
void tec1WriteMemory(uint32_t address, uint32_t value) { tec1PokeMemory((uint16_t)address, (uint8_t)value); }
