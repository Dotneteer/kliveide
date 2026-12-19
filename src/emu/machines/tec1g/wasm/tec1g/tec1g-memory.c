/*
 * The TEC-1G memory map (`dev/research/tec-1g/README.md` §4; plan §2.2, §3.2, D7).
 *
 *   0000-07FF  shadow on (system latch bit 0 = 0, the reset state): the ROM window's first 2K, the bytes at C000-C7FF;
 *              writes are lost (the ROM is selected, not the RAM: RP §4.1, DERIVED, Q3). Shadow off: RAM
 *   0800-3FFF  RAM, bank 0 (U8)
 *   4000-7FFF  RAM, bank 1; writes ignored while PROTECT (latch bit 1) is 1 (U14)
 *   8000-BFFF  U9: empty (FFh, the RN1 pull-ups), a 32K RAM or a ROM; a 32K chip's A14 is EXPAND (latch bit 2)
 *   C000-FFFF  U7: the ROM window, the 16K of the chip SW3 (A14) and SW4 (A15) select; a 2K chip repeats, a 2732's
 *              A11 is SW3 (RP §4.3); an 8K chip repeats (its nets are open question Q4)
 *
 * The store, `tec1gStore`, holds the chip at 00000 (64K), the RAM at 10000 (32K) and U9 at 18000 (32K). The map is
 * two tables of 2K pages, rebuilt by `tec1gRebuildPages` whenever the system latch, the switches, RESET or the board
 * change it: the CPU's reads and writes stay a lookup (§3.2).
 */

#define TEC1G_STORE_ROM 0x00000u
#define TEC1G_STORE_RAM 0x10000u
#define TEC1G_STORE_U9 0x18000u

#define TEC1G_LATCH_SHADOW_OFF 0x01u
#define TEC1G_LATCH_PROTECT 0x02u
#define TEC1G_LATCH_EXPAND 0x04u
#define TEC1G_LATCH_CAPS 0x80u

/* The system latch (U13), port FFh; RESET clears it (RP §5.2) */
static uint8_t tec1gSystemLatch;

/* The chip offset of the ROM window's first byte (the 16K SW3/SW4 select), before the chip-size wrap */
static uint32_t tec1gRomWindowBase(void) {
  if (tec1gChipSize == 0x1000u) return tec1gRomA14 ? 0x0800u : 0u;
  if (tec1gChipSize <= 0x4000u) return 0u;
  if (tec1gChipSize == 0x8000u) return tec1gRomA14 ? 0x4000u : 0u;
  return (tec1gRomA15 ? 0x8000u : 0u) + (tec1gRomA14 ? 0x4000u : 0u);
}

/* A ROM window offset (0000-3FFF) as a chip offset: a 2K or 4K chip sees A0-A10 only; an 8K chip wraps */
static inline uint32_t tec1gRomOffset(uint32_t windowOffset) {
  if (tec1gChipSize <= 0x1000u) return tec1gRomWindowBase() + (windowOffset & 0x07ffu);
  return (tec1gRomWindowBase() + windowOffset) & (tec1gChipSize - 1u);
}

/* A CPU address's place in the store, or -1 for nothing; `write` maps writes (ROMs take none) */
static int32_t tec1gMapAddress(uint16_t address, uint8_t write) {
  const uint32_t a = address;
  if (a < 0x0800u && !(tec1gSystemLatch & TEC1G_LATCH_SHADOW_OFF)) {
    return write ? -1 : (int32_t)(TEC1G_STORE_ROM + tec1gRomOffset(a));
  }
  if (a < 0x8000u) {
    if (write && a >= 0x4000u && (tec1gSystemLatch & TEC1G_LATCH_PROTECT)) return -1;
    return (int32_t)(TEC1G_STORE_RAM + a);
  }
  if (a < 0xc000u) {
    if (tec1gU9 == TEC1G_U9_EMPTY || (write && tec1gU9 == TEC1G_U9_ROM)) return -1;
    uint32_t offset = a - 0x8000u;
    if (tec1gU9Size > 0x4000u && (tec1gSystemLatch & TEC1G_LATCH_EXPAND)) offset += 0x4000u;
    return (int32_t)(TEC1G_STORE_U9 + (offset & (tec1gU9Size - 1u)));
  }
  return write ? -1 : (int32_t)(TEC1G_STORE_ROM + tec1gRomOffset(a - 0xc000u));
}

static int32_t tec1gReadPages[32];
static int32_t tec1gWritePages[32];

static void tec1gRebuildPages(void) {
  for (uint32_t page = 0u; page < 32u; page++) {
    const uint16_t address = (uint16_t)(page << 11);
    tec1gReadPages[page] = tec1gMapAddress(address, 0u);
    tec1gWritePages[page] = tec1gMapAddress(address, 1u);
  }
}

/* The pull-ups: what a read where nothing answers returns (RP §4.2, SCH RN1) */
#define TEC1G_OPEN_BUS 0xffu

static inline uint8_t tec1gPeekMemory(uint16_t address) {
  const int32_t base = tec1gReadPages[address >> 11];
  return base < 0 ? TEC1G_OPEN_BUS : tec1gStore[base + (address & 0x07ffu)];
}

static uint8_t tec1gCpuReadMemory(uint16_t address) { return tec1gPeekMemory(address); }

static void tec1gCpuWriteMemory(uint16_t address, uint8_t value) {
  const int32_t base = tec1gWritePages[address >> 11];
  if (base >= 0) tec1gStore[base + (address & 0x07ffu)] = value;
}

/* The IDE's writes: what the CPU would read there, so the memory editor may patch the shadowed ROM (§3.2) */
static void tec1gPokeMemory(uint16_t address, uint8_t value) {
  const int32_t base = tec1gReadPages[address >> 11];
  if (base >= 0) tec1gStore[base + (address & 0x07ffu)] = value;
}

uint32_t tec1gReadMemory(uint32_t address) { return tec1gPeekMemory((uint16_t)address); }
void tec1gWriteMemory(uint32_t address, uint32_t value) { tec1gPokeMemory((uint16_t)address, (uint8_t)value); }

/* Where a CPU address reads from in the store (the memory view's "which chip"), or -1 */
int32_t tec1gGetReadOffset(uint32_t address) {
  const int32_t base = tec1gReadPages[(address & 0xffffu) >> 11];
  return base < 0 ? -1 : base + (int32_t)(address & 0x07ffu);
}

/* The system latch was written (or cleared): the map, the bar and CAPS follow */
static void tec1gSetSystemLatch(uint8_t value) {
  tec1gSystemLatch = value;
  tec1gRebuildPages();
  tec1gOnSystemLatchChanged();
}

uint32_t tec1gGetSystemLatch(void) { return tec1gSystemLatch; }
