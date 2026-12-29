/*
 * The VIC-20's memory (`dev/plans/commodore/VIC20.md` §2, step 9c): the RAM blocks, the ROMs, a cartridge's ROM, colour RAM and
 * what the VIC sees. Klive's own code, written from `dev/research/commodore/VIC20.md` §3 (cited as VIC20 §n). Part of
 * `vic20.c`'s translation unit; it reads the machine's globals.
 */

/* The RAM expansion's blocks, `vic20Init`'s mask: any combination (VIC20 §3.1, §3.4) */
#define VIC20_RAM_3K 0x01u     /* $0400-$0FFF */
#define VIC20_RAM_BLK1 0x02u   /* $2000-$3FFF */
#define VIC20_RAM_BLK2 0x04u   /* $4000-$5FFF */
#define VIC20_RAM_BLK3 0x08u   /* $6000-$7FFF */
#define VIC20_RAM_BLK5 0x10u   /* $A000-$BFFF */
#define VIC20_RAM_ALL 0x1Fu

/* What a 1K page reads */
#define VIC20_MAP_OPEN 0
#define VIC20_MAP_RAM 1
#define VIC20_MAP_CHAR 2
#define VIC20_MAP_IO 3         /* the VIC and the VIAs, $9000-$93FF */
#define VIC20_MAP_COLOR 4
#define VIC20_MAP_BASIC 5
#define VIC20_MAP_KERNAL 6
#define VIC20_MAP_CART 7

/* RAM by CPU address; an address without a RAM chip is never read from here */
static uint8_t vic20Ram[65536];
static uint8_t vic20Basic[8192];
static uint8_t vic20Kernal[8192];
static uint8_t vic20Chargen[4096];
static uint8_t vic20ColorRam[1024];

static uint8_t vic20RamBlocks;

/*
 * A generic cartridge (VIC20.md D-9.4; VIC20 §3.5): ROM in BLK1, 2, 3 and 5, 8K each, in this order. The blocks it holds are
 * `VIC20_RAM_BLK*` bits; it answers in place of RAM fitted there. The host lays out smaller ROMs and their mirrors.
 */
#define VIC20_CART_BLOCKS (VIC20_RAM_BLK1 | VIC20_RAM_BLK2 | VIC20_RAM_BLK3 | VIC20_RAM_BLK5)
static uint8_t vic20CartRom[0x8000];
static uint8_t vic20CartBlocks;
static inline uint8_t vic20CartRead(uint16_t address) {
  return vic20CartRom[address < 0x8000u ? address - 0x2000u : address - 0xA000u + 0x6000u];
}
static uint8_t vic20Map[64];

static void vic20MapPages(uint32_t from, uint32_t to, uint8_t kind) {
  for (uint32_t page = from >> 10; page < to >> 10; page++) vic20Map[page] = kind;
}

static void vic20BuildMap(void) {
  vic20MapPages(0x0000u, 0x10000u, VIC20_MAP_OPEN);
  vic20MapPages(0x0000u, 0x0400u, VIC20_MAP_RAM);
  if (vic20RamBlocks & VIC20_RAM_3K) vic20MapPages(0x0400u, 0x1000u, VIC20_MAP_RAM);
  vic20MapPages(0x1000u, 0x2000u, VIC20_MAP_RAM);
  if (vic20RamBlocks & VIC20_RAM_BLK1) vic20MapPages(0x2000u, 0x4000u, VIC20_MAP_RAM);
  if (vic20RamBlocks & VIC20_RAM_BLK2) vic20MapPages(0x4000u, 0x6000u, VIC20_MAP_RAM);
  if (vic20RamBlocks & VIC20_RAM_BLK3) vic20MapPages(0x6000u, 0x8000u, VIC20_MAP_RAM);
  vic20MapPages(0x8000u, 0x9000u, VIC20_MAP_CHAR);
  vic20MapPages(0x9000u, 0x9400u, VIC20_MAP_IO);
  vic20MapPages(0x9400u, 0x9800u, VIC20_MAP_COLOR);
  if (vic20RamBlocks & VIC20_RAM_BLK5) vic20MapPages(0xA000u, 0xC000u, VIC20_MAP_RAM);
  if (vic20CartBlocks & VIC20_RAM_BLK1) vic20MapPages(0x2000u, 0x4000u, VIC20_MAP_CART);
  if (vic20CartBlocks & VIC20_RAM_BLK2) vic20MapPages(0x4000u, 0x6000u, VIC20_MAP_CART);
  if (vic20CartBlocks & VIC20_RAM_BLK3) vic20MapPages(0x6000u, 0x8000u, VIC20_MAP_CART);
  if (vic20CartBlocks & VIC20_RAM_BLK5) vic20MapPages(0xA000u, 0xC000u, VIC20_MAP_CART);
  vic20MapPages(0xC000u, 0xE000u, VIC20_MAP_BASIC);
  vic20MapPages(0xE000u, 0x10000u, VIC20_MAP_KERNAL);
}

/*
 * The RAM at power-on (VIC20.md V9): $FF at even addresses, $00 at odd ones, the commonest pattern in the dumps of
 * VICE's `raminitpattern` readme. That readme names two programs that need $FF at $0288 and at $1046.
 */
static void vic20InitRam(void) {
  for (uint32_t i = 0; i < 65536u; i++) vic20Ram[i] = (i & 1u) ? 0x00 : 0xFF;
  for (uint32_t i = 0; i < 1024u; i++) vic20ColorRam[i] = 0;
}

/*
 * The VIC's 16K (VIC20 §3.3): the character ROM, colour RAM as data, and the internal RAM. The RAM expansion, the 3K
 * block at $2400 included, is out of its reach (VIC20.md V2): the bus keeps the last byte there.
 */
static inline uint8_t vic20VicFetch(uint16_t address) {
  if (address >= 0x3000u) return vic20Ram[address - 0x2000u];
  if (address < 0x1000u) return vic20Chargen[address];
  if (address >= 0x2000u && address < 0x2400u) return vic20Ram[address - 0x2000u];
  if (address >= 0x1400u && address < 0x1800u) return (uint8_t)(vic20ColorRam[address & 0x3FFu] | (vic20Vic.bus & 0xF0u));
  return vic20Vic.bus;
}

/* The colour nibble comes with the matrix byte, by the matrix address's low ten bits (VIC20 §3.2) */
static inline uint8_t vic20VicColor(uint16_t address) { return vic20ColorRam[address & 0x3FFu]; }
