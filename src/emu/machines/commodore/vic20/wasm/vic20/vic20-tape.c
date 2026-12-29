/*
 * The VIC-20's cassette port (`dev/plans/commodore/VIC20.md` step 9i; VIC20 §5; `common/wasm/cbm-tape.c`): the motor is VIA1's
 * CA2 through a transistor, on while the pin is low (an input floats high: off); the sense line is VIA1's PA6, low while a
 * key is held; the write line is VIA2's PB3, the keyboard's line 3 too; the read line is VIA2's CA1. Klive's own code.
 * Part of `vic20.c`'s translation unit.
 */
#include "../../../common/wasm/cbm-tape.c"

static CbmTape vic20Tape;

/* The read line: a pulse ends as it falls; it rises again half a pulse later, for a program that reads the other edge */
static uint8_t vic20TapeReadLow;
static uint32_t vic20TapeRiseAt; /* cycles left in the pulse when it rises; 0: the pulse has not begun */

/* `vic20UpdateVia1Pins` reads the deck's mode */
static void vic20TapeApplySense(void) {}

static uint32_t vic20TapeMotorLine(void) { return via6522Ca2(&vic20Via1) == 0u; }

static void vic20TapeRead(uint8_t low) {
  vic20TapeReadLow = low;
  via6522SetCa1(&vic20Via2, (uint8_t)!low);
}

/* One cycle of the deck, before the VIAs' tick */
static inline void vic20TapeCycle(void) {
  const uint8_t write = (uint8_t)((via6522DrivenB(&vic20Via2) >> 3) & 1u);
  if (cbmTapeCycle(&vic20Tape, (uint8_t)vic20TapeMotorLine(), write)) {
    /* --- A pulse of a cycle or two has not risen yet: it rises and falls here */
    if (vic20TapeReadLow) vic20TapeRead(0);
    vic20TapeRead(1);
    vic20TapeRiseAt = 0u;
  } else if (vic20TapeReadLow && vic20Tape.left != 0u) {
    if (vic20TapeRiseAt == 0u) vic20TapeRiseAt = vic20Tape.left / 2u + 1u;
    else if (vic20Tape.left < vic20TapeRiseAt) vic20TapeRead(0);
  }
}

static void vic20TapeReset(void) {
  vic20TapeRiseAt = 0u;
  vic20TapeRead(0);
}

#include "../../../common/wasm/cbm-tape-exports.c"
