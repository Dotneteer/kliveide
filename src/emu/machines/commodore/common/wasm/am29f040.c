/*
 * The Am29F040B flash chip (512K, eight 64K sectors), as the EasyFlash cartridge has two of (`c64-cart.c`). Klive's
 * own code, written from AMD's data sheet (publication 21445, `dev/research/commodore/C64_SYSTEM.md` §5.7).
 *
 * Commands are bus writes: the unlock cycles ($555 <- $AA, $2AA <- $55, only A0-A10 decoded), then autoselect ($90),
 * byte program ($A0, then the byte at its address), or $80 and a second unlock for chip erase ($10) and sector erase
 * ($30 at the sector). $F0 resets. While the chip works, reads give the status bits: DQ7 (the complement of the
 * programmed bit, 0 while erasing), DQ6 (toggles at each read), DQ5 (the operation failed), DQ3 (the sector-erase
 * time-out is over) and DQ2 (toggles in a sector being erased).
 *
 * Times are the data sheet's typical ones in machine cycles, a cycle taken as a microsecond. A byte that would need
 * a 0 turned into a 1 fails after the maximum program time with DQ5 set, until a reset.
 *
 * `now` is the caller's cycle counter; it may wrap, as the owner advances the chip at least once a frame. The array
 * and the dirty flags are the owner's.
 */

#define AM29F_SECTOR_SIZE 0x10000u
#define AM29F_PROGRAM_CYCLES 7u
#define AM29F_PROGRAM_FAIL_CYCLES 300u
#define AM29F_WINDOW_CYCLES 80u
#define AM29F_SECTOR_ERASE_CYCLES 1000000u

/* --- What the chip is doing */
#define AM29F_IDLE 0
#define AM29F_PROGRAM 1
/* The sector-erase time-out: more sectors may be named */
#define AM29F_WINDOW 2
#define AM29F_ERASE 3
#define AM29F_CHIP_ERASE 4
/* A program operation that ran out of time (DQ5) */
#define AM29F_FAILED 5

/* --- How far a command sequence has come */
#define AM29F_STEP_READ 0
#define AM29F_STEP_UNLOCK1 1
#define AM29F_STEP_UNLOCK2 2
#define AM29F_STEP_PROGRAM 3
#define AM29F_STEP_SETUP 4
#define AM29F_STEP_ERASE_UNLOCK1 5
#define AM29F_STEP_ERASE_UNLOCK2 6

typedef struct {
  uint8_t step;
  uint8_t op;
  uint8_t autoselect;
  /* A sector erase is suspended ($B0) */
  uint8_t suspended;
  /* The sectors being erased, a bit each */
  uint8_t sectors;
  /* The byte being programmed, and whether it can succeed */
  uint8_t programData;
  uint8_t programFails;
  /* DQ6 and DQ2 as the next status read gives them */
  uint8_t toggle;
  /* The cycle the operation ends in; the cycles a suspended erase has left */
  uint32_t end;
  uint32_t left;
} Am29f040;

static void am29fPowerOn(Am29f040 *c) {
  c->step = AM29F_STEP_READ;
  c->op = AM29F_IDLE;
  c->autoselect = 0;
  c->suspended = 0;
  c->sectors = 0;
  c->programData = 0;
  c->programFails = 0;
  c->toggle = 0;
  c->end = 0;
  c->left = 0;
}

static inline uint8_t am29fDue(const Am29f040 *c, uint32_t now) { return (uint8_t)((int32_t)(now - c->end) >= 0); }

/* Whether a read may give something other than the array */
static inline uint8_t am29fActive(const Am29f040 *c) {
  return (uint8_t)(c->op | c->autoselect | c->suspended);
}

static uint32_t am29fEraseCycles(uint8_t sectors) {
  uint32_t cycles = 0;
  for (; sectors; sectors = (uint8_t)(sectors & (sectors - 1u))) cycles += AM29F_SECTOR_ERASE_CYCLES;
  return cycles;
}

/*
 * Brings the chip to `now`. Returns the sectors whose erase began (a bit each): the owner fills them with $FF, which
 * no read sees before the erase ends
 */
static uint8_t am29fAdvance(Am29f040 *c, uint32_t now) {
  uint8_t erased = 0;
  if (c->op == AM29F_WINDOW && am29fDue(c, now)) {
    erased = c->sectors;
    c->op = AM29F_ERASE;
    c->end += am29fEraseCycles(c->sectors);
  }
  if (c->op == AM29F_PROGRAM && am29fDue(c, now)) {
    c->op = c->programFails ? AM29F_FAILED : AM29F_IDLE;
  } else if ((c->op == AM29F_ERASE || c->op == AM29F_CHIP_ERASE) && am29fDue(c, now)) {
    c->op = AM29F_IDLE;
    c->sectors = 0;
  }
  return erased;
}

/* What a read gives at `now` (the chip advanced to it); `data` is the array's byte */
static uint8_t am29fValue(const Am29f040 *c, uint32_t address, uint8_t data) {
  const uint8_t selected = (uint8_t)((c->sectors >> (address / AM29F_SECTOR_SIZE)) & 1u);
  const uint8_t dq6 = (uint8_t)(c->toggle & 0x40u);
  const uint8_t dq2 = (uint8_t)(selected ? (c->toggle & 0x04u) : 0u);
  switch (c->op) {
    case AM29F_PROGRAM: return (uint8_t)(((uint8_t)~c->programData & 0x80u) | dq6);
    case AM29F_FAILED: return (uint8_t)(((uint8_t)~c->programData & 0x80u) | dq6 | 0x20u);
    case AM29F_WINDOW: return (uint8_t)(dq6 | dq2);
    case AM29F_ERASE:
    case AM29F_CHIP_ERASE: return (uint8_t)(dq6 | 0x08u | dq2);
    default: break;
  }
  if (c->autoselect) {
    switch (address & 0xFFu) {
      case 0x00: return 0x01; /* AMD */
      case 0x01: return 0xA4; /* Am29F040B */
      default: return 0x00; /* $02: the sector is not protected */
    }
  }
  if (c->suspended && selected) return (uint8_t)(0x80u | dq2);
  return data;
}

/* A read has happened: the toggle bits change for the next one while the chip gives its status */
static inline void am29fAfterRead(Am29f040 *c) {
  if (c->op || c->suspended) c->toggle ^= 0x44u;
}

/* What a write asks the owner to do with the array */
typedef struct {
  /* The sectors to fill with $FF */
  uint8_t erase;
  /* AND `value` into the addressed byte */
  uint8_t program;
} Am29fEffect;

/* A bus write, the chip advanced to `now`; `data` is the array's byte at the address */
static Am29fEffect am29fWrite(Am29f040 *c, uint32_t address, uint8_t value, uint8_t data, uint32_t now) {
  Am29fEffect effect = {0, 0};
  switch (c->op) {
    case AM29F_PROGRAM:
    case AM29F_CHIP_ERASE:
      return effect;
    case AM29F_FAILED:
      if (value == 0xF0) c->op = AM29F_IDLE;
      return effect;
    case AM29F_ERASE:
      if (value == 0xB0) {
        c->left = c->end - now;
        c->suspended = 1;
        c->op = AM29F_IDLE;
      }
      return effect;
    case AM29F_WINDOW:
      if (value == 0x30) {
        c->sectors |= (uint8_t)(1u << (address / AM29F_SECTOR_SIZE));
        c->end = now + AM29F_WINDOW_CYCLES;
      } else if (value == 0xB0) {
        effect.erase = c->sectors;
        c->left = am29fEraseCycles(c->sectors);
        c->suspended = 1;
        c->op = AM29F_IDLE;
      } else {
        c->op = AM29F_IDLE;
        c->sectors = 0;
      }
      return effect;
    default:
      break;
  }

  if (c->step == AM29F_STEP_PROGRAM) {
    c->step = AM29F_STEP_READ;
    /* --- A suspended erase's own sectors cannot be programmed */
    if (c->suspended && ((c->sectors >> (address / AM29F_SECTOR_SIZE)) & 1u)) return effect;
    c->programData = value;
    c->programFails = (uint8_t)((value & (uint8_t)~data) != 0);
    c->op = AM29F_PROGRAM;
    c->end = now + (c->programFails ? AM29F_PROGRAM_FAIL_CYCLES : AM29F_PROGRAM_CYCLES);
    effect.program = 1;
    return effect;
  }
  if (value == 0xF0) {
    c->step = AM29F_STEP_READ;
    c->autoselect = 0;
    return effect;
  }
  if (c->suspended && c->step == AM29F_STEP_READ && value == 0x30) {
    c->suspended = 0;
    c->autoselect = 0;
    c->op = AM29F_ERASE;
    c->end = now + c->left;
    return effect;
  }

  const uint32_t command = address & 0x7FFu;
  const uint8_t unlock1 = (uint8_t)(command == 0x555u && value == 0xAA);
  const uint8_t unlock2 = (uint8_t)(command == 0x2AAu && value == 0x55);
  const uint8_t step = c->step;
  /* --- A write out of sequence takes the chip back to reading */
  c->step = AM29F_STEP_READ;
  switch (step) {
    case AM29F_STEP_READ:
      if (unlock1) {
        c->step = AM29F_STEP_UNLOCK1;
        return effect;
      }
      break;
    case AM29F_STEP_UNLOCK1:
      if (unlock2) {
        c->step = AM29F_STEP_UNLOCK2;
        return effect;
      }
      break;
    case AM29F_STEP_UNLOCK2:
      if (command != 0x555u) break;
      if (value == 0x90) {
        c->autoselect = 1;
        return effect;
      }
      if (value == 0xA0) c->step = AM29F_STEP_PROGRAM;
      if (value == 0x80 && !c->suspended) c->step = AM29F_STEP_SETUP;
      break;
    case AM29F_STEP_SETUP:
      if (unlock1) c->step = AM29F_STEP_ERASE_UNLOCK1;
      break;
    case AM29F_STEP_ERASE_UNLOCK1:
      if (unlock2) c->step = AM29F_STEP_ERASE_UNLOCK2;
      break;
    case AM29F_STEP_ERASE_UNLOCK2:
      if (value == 0x30) {
        c->sectors = (uint8_t)(1u << (address / AM29F_SECTOR_SIZE));
        c->op = AM29F_WINDOW;
        c->end = now + AM29F_WINDOW_CYCLES;
      } else if (command == 0x555u && value == 0x10) {
        c->sectors = 0xFF;
        c->op = AM29F_CHIP_ERASE;
        c->end = now + am29fEraseCycles(0xFF);
        effect.erase = 0xFF;
      }
      break;
    default:
      break;
  }
  c->autoselect = 0;
  return effect;
}
