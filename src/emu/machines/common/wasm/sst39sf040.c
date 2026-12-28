/*
 * An SST39SF040 flash chip, 512K in sectors of 4K (`dev/plans/RC2014_PLAN.md` §9 (h)): the RC2014 Zed's ROM. Klive's own code,
 * written from the datasheet as the research pack `dev/research/rc2014/README.md` §6 records it (RP).
 *
 * A write to the chip is a step of a command: AAh to 5555h, 55h to 2AAAh, then to 5555h A0h (the next write is a byte to program),
 * 80h (erase; AAh and 55h again, then 30h to a sector or 10h to 5555h), 90h (the chip's identity) or F0h (back to its
 * content). Only A0-A14 count in a command's address. Programming only turns 1s into 0s.
 *
 * While it works a read gives bit 7 as the opposite of the byte programmed (0 for an erase), and bit 6 changes from read to read.
 * ASSUMED: the work takes the datasheet's longest time - 20 us a byte, 25 ms a sector, 100 ms the chip; the status's other
 * bits are 0; and a wrong step ends a command.
 *
 * The including core defines, before including this file:
 *   FLASH_BYTES               its content
 *   FLASH_TACTS(microseconds) a time in T-states
 */

#ifndef FLASH_BYTES
#error "Define FLASH_BYTES and FLASH_TACTS before including sst39sf040.c"
#endif

#define FLASH_SIZE 0x80000u
#define FLASH_SECTOR 0x1000u
#define FLASH_MAKER 0xbfu
#define FLASH_DEVICE 0xb7u

enum { FLASH_IDLE, FLASH_FIRST, FLASH_COMMAND, FLASH_PROGRAM, FLASH_ERASE, FLASH_ERASE_FIRST, FLASH_ERASE_COMMAND };

static uint8_t flashStep;
static uint8_t flashIdentity;
/* T-states of work left, and what a read gives meanwhile */
static uint32_t flashBusyTacts;
static uint8_t flashStatus;
/* The content is not the host's any more */
static uint8_t flashChanged;

/* A read is not simply the content */
static inline uint8_t flashAnswers(void) { return flashIdentity || flashBusyTacts; }

static uint8_t flashPeek(uint32_t address) {
  if (flashBusyTacts) return flashStatus;
  if (flashIdentity) return (address & 1u) ? FLASH_DEVICE : FLASH_MAKER;
  return FLASH_BYTES[address];
}
static uint8_t flashRead(uint32_t address) {
  const uint8_t value = flashPeek(address);
  if (flashBusyTacts) flashStatus ^= 0x40u;
  return value;
}

static void flashStart(uint32_t microseconds, uint8_t status) {
  flashBusyTacts = FLASH_TACTS(microseconds);
  flashStatus = status;
  flashChanged = 1u;
}

static void flashWrite(uint32_t address, uint8_t value) {
  if (flashBusyTacts) return;
  const uint32_t at = address & 0x7fffu;
  const uint8_t step = flashStep;
  flashStep = FLASH_IDLE;
  switch (step) {
    case FLASH_PROGRAM:
      FLASH_BYTES[address] &= value;
      flashStart(20u, (uint8_t)(~value & 0x80u));
      return;
    case FLASH_FIRST:
    case FLASH_ERASE_FIRST:
      if (at == 0x2aaau && value == 0x55u) flashStep = step == FLASH_FIRST ? FLASH_COMMAND : FLASH_ERASE_COMMAND;
      return;
    case FLASH_COMMAND:
      if (at != 0x5555u) return;
      if (value == 0xa0u) flashStep = FLASH_PROGRAM;
      if (value == 0x80u) flashStep = FLASH_ERASE;
      if (value == 0x90u) flashIdentity = 1u;
      if (value == 0xf0u) flashIdentity = 0u;
      return;
    case FLASH_ERASE:
      if (at == 0x5555u && value == 0xaau) flashStep = FLASH_ERASE_FIRST;
      return;
    case FLASH_ERASE_COMMAND: {
      const uint8_t chip = value == 0x10u && at == 0x5555u;
      if (!chip && value != 0x30u) return;
      const uint32_t from = chip ? 0u : address & ~(FLASH_SECTOR - 1u);
      const uint32_t to = chip ? FLASH_SIZE : from + FLASH_SECTOR;
      for (uint32_t i = from; i < to; i++) FLASH_BYTES[i] = 0xffu;
      flashStart(chip ? 100000u : 25000u, 0u);
      return;
    }
    default:
      if (value == 0xf0u) flashIdentity = 0u;
      if (at == 0x5555u && value == 0xaau) flashStep = FLASH_FIRST;
      return;
  }
}

static inline void flashAdvance(uint32_t tacts) { flashBusyTacts = tacts < flashBusyTacts ? flashBusyTacts - tacts : 0u; }

/* The power comes on. The chip has no reset pin */
static void flashPowerOn(void) {
  flashStep = FLASH_IDLE;
  flashIdentity = 0u;
  flashBusyTacts = 0u;
  flashStatus = 0u;
}
