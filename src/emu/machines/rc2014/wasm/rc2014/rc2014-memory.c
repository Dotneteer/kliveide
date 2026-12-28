/*
 * The memory (`dev/research/rc2014/README.md` §4). The store holds the ROM chip at 00000h and the RAM at 80000h, each as
 * large as the largest module has; the CPU sees it through eight 8K pages.
 *
 *               Classic II, Mini II     Pro, Mini II with the CP/M kit
 *                                       PAGE = 0          PAGE = 1
 *   0000-7FFF   the ROM window          the ROM window    RAM
 *   8000-FFFF   RAM                     RAM               RAM
 *
 * The ROM window is 8K, 16K or 32K from 0000h, as the jumpers say; above it nothing answers. The Mini II with an 8K window
 * does not look at A13, so there the 8K repeats at 2000h (RP §4).
 *
 * The Zed has four windows of 16K, each with a page number (RP §6): 00h-1Fh the ROM's 32 pages, 20h-3Fh the RAM's, 40h-7Fh
 * nothing, and bit 7 is not looked at. With paging off all four windows show ROM page 0, so there is no RAM then.
 *
 * ASSUMED: a read that nothing answers gives FFh; the data bus has no pull-ups on the schematics (RP §4, Q4). The CPU
 * cannot write the ROM; the Zed's is a flash chip, whose commands are writes (`sst39sf040.c`). On the Pro a write under the ROM is lost, not taken by the RAM behind it (RP §5).
 */

#define RC2014_PAGE_SHIFT 13u
#define RC2014_PAGE_SIZE 0x2000u
#define RC2014_PAGE_NONE 0xffffffffu

/* Where each 8K page of the address space reads from and writes to: a place in the store, or none */
static uint32_t rc2014ReadPage[8];
static uint32_t rc2014WritePage[8];

/* The jumpers: the window's place in the ROM chip, and its 8K pages. Changed ones are taken at the next RESET (plan §3.6) */
static uint32_t rc2014RomBase;
static uint32_t rc2014RomPages = 1u;
static uint32_t rc2014TargetRomBase;
static uint32_t rc2014TargetRomPages = 1u;

/* The page register's one bit: 1 takes the ROM out and puts the lower 32K of RAM in (RP §5). On the Zed: paging is on (RP §6) */
static uint8_t rc2014Page;

/* The Zed's page numbers, a window each. ASSUMED: FFh at power-on, which shows nothing; the real chips come up at random */
static uint8_t rc2014ZedPages[4];
#define RC2014_ZED_POWER_ON_PAGE 0xffu

/* Where an 8K page of the Zed's address space is in the store: its ROM and RAM lie there one after the other */
static uint32_t rc2014ZedPageAt(uint32_t page) {
  const uint32_t number = rc2014Page ? rc2014ZedPages[page >> 1] & 0x7fu : 0u;
  return number < 0x40u ? number * 2u * RC2014_PAGE_SIZE + (page & 1u) * RC2014_PAGE_SIZE : RC2014_PAGE_NONE;
}

static uint32_t rc2014RomPageAt(uint32_t page) {
  if (page < rc2014RomPages) return rc2014RomBase + page * RC2014_PAGE_SIZE;
  const uint8_t repeats = rc2014MemoryModule == RC2014_MEMORY_MINI2 || rc2014MemoryModule == RC2014_MEMORY_MINI2_CPM;
  return repeats && page == 1u ? rc2014RomBase : RC2014_PAGE_NONE;
}

/* The upper 32K of RAM come first in the store: every model has them */
static void rc2014MapMemory(void) {
  if (rc2014MemoryModule == RC2014_MEMORY_ZED) {
    for (uint32_t page = 0u; page < 8u; page++) {
      const uint32_t place = rc2014ZedPageAt(page);
      rc2014ReadPage[page] = place;
      rc2014WritePage[page] = place >= RC2014_RAM_BASE ? place : RC2014_PAGE_NONE;
    }
    return;
  }
  for (uint32_t page = 0u; page < 8u; page++) {
    const uint32_t ramPage = RC2014_RAM_BASE + ((page + 4u) & 7u) * RC2014_PAGE_SIZE;
    const uint8_t ram = page >= 4u || rc2014Page;
    rc2014ReadPage[page] = ram ? ramPage : rc2014RomPageAt(page);
    rc2014WritePage[page] = ram ? ramPage : RC2014_PAGE_NONE;
  }
}

static void rc2014SetPage(uint8_t page) {
  rc2014Page = page;
  if (rc2014HasPageRegister()) rc2014SetLights(RC2014_LIGHT_RAM, page);
  rc2014MapMemory();
}
uint32_t rc2014GetPage(void) { return rc2014Page; }

static void rc2014SetZedPage(uint32_t window, uint8_t number) {
  rc2014ZedPages[window & 3u] = number;
  rc2014MapMemory();
}
uint32_t rc2014GetWindowPage(uint32_t window) { return rc2014ZedPages[window & 3u]; }

/* A CPU address's place in the store, or none */
static inline uint32_t rc2014ReadPlace(uint16_t address) {
  const uint32_t base = rc2014ReadPage[address >> RC2014_PAGE_SHIFT];
  return base == RC2014_PAGE_NONE ? base : base + (address & (RC2014_PAGE_SIZE - 1u));
}
static inline uint32_t rc2014WritePlace(uint16_t address) {
  const uint32_t base = rc2014WritePage[address >> RC2014_PAGE_SHIFT];
  return base == RC2014_PAGE_NONE ? base : base + (address & (RC2014_PAGE_SIZE - 1u));
}

/* The Zed's ROM chip (RP §6): its /WE is on /WR. The other kits' chips take no write */
#define FLASH_BYTES rc2014Store
#define FLASH_TACTS(microseconds) (rc2014Clock / 100000u * (microseconds) / 10u * rc2014ClockMultiplier)
#include "../../../common/wasm/sst39sf040.c"
_Static_assert(FLASH_SIZE == RC2014_ROM_SIZE, "The store's ROM is not the flash chip's size");

/* The memory as the CPU would read it, without what the read does */
static inline uint8_t rc2014PeekMemory(uint16_t address) {
  const uint32_t place = rc2014ReadPlace(address);
  if (place == RC2014_PAGE_NONE) return 0xffu;
  return place < RC2014_ROM_SIZE && flashAnswers() ? flashPeek(place) : rc2014Store[place];
}
static inline void rc2014PokeMemory(uint16_t address, uint8_t value) {
  const uint32_t place = rc2014WritePlace(address);
  if (place != RC2014_PAGE_NONE) rc2014Store[place] = value;
}

static inline uint8_t rc2014CpuReadMemory(uint16_t address) {
  const uint32_t place = rc2014ReadPlace(address);
  if (place == RC2014_PAGE_NONE) return 0xffu;
  return place < RC2014_ROM_SIZE && flashAnswers() ? flashRead(place) : rc2014Store[place];
}
static void RC2014_NOINLINE rc2014WriteFlash(uint16_t address, uint8_t value) {
  const uint32_t place = rc2014ReadPlace(address);
  if (rc2014MemoryModule == RC2014_MEMORY_ZED && place < RC2014_ROM_SIZE) flashWrite(place, value);
}
static inline void rc2014CpuWriteMemory(uint16_t address, uint8_t value) {
  const uint32_t place = rc2014WritePlace(address);
  if (place != RC2014_PAGE_NONE) rc2014Store[place] = value;
  else rc2014WriteFlash(address, value);
}
/* The host's: whether a program changed the chip since the host filled it, and that the host has it now */
uint32_t rc2014FlashGetChanged(void) { return flashChanged; }
void rc2014FlashSetUnchanged(void) { flashChanged = 0u; }

uint32_t rc2014ReadMemory(uint32_t address) { return rc2014PeekMemory((uint16_t)address); }
void rc2014WriteMemory(uint32_t address, uint32_t value) { rc2014PokeMemory((uint16_t)address, (uint8_t)value); }

/* The ROM chip, which the host fills: its place in the store is the start */
uint32_t rc2014GetRomCapacity(void) { return RC2014_ROM_SIZE; }
/*
 * The jumpers, from the next RESET: which 8K bank of the chip the window starts with, and its size in 8K pages. The CPU's own
 * lines are the low ones of a larger window, so it starts at a multiple of its size
 */
void rc2014SetRomBank(uint32_t bank, uint32_t pages) {
  rc2014TargetRomPages = pages == 2u || pages == 4u ? pages : 1u;
  rc2014TargetRomBase = (bank & (RC2014_ROM_SIZE / RC2014_PAGE_SIZE - 1u) & ~(rc2014TargetRomPages - 1u)) * RC2014_PAGE_SIZE;
}
uint32_t rc2014GetRomBank(void) { return rc2014RomBase / RC2014_PAGE_SIZE; }
uint32_t rc2014GetRomPages(void) { return rc2014RomPages; }

/* Power-on, before the RESET; a RESET leaves the page numbers alone (RP §6) */
static void rc2014MemoryPowerOn(void) {
  for (uint32_t i = 0u; i < 4u; i++) rc2014ZedPages[i] = RC2014_ZED_POWER_ON_PAGE;
  flashPowerOn();
}

/* RESET: the ROM is in, where the jumpers say */
static void rc2014MemoryReset(void) {
  rc2014RomBase = rc2014TargetRomBase;
  rc2014RomPages = rc2014TargetRomPages;
  rc2014SetPage(0u);
}
