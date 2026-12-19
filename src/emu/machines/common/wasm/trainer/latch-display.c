/*
 * Six multiplexed seven-segment digits behind two latches, shared by the trainer boards (the Southern
 * Cross, the TEC-1; `dev/plans/TEC1_PLAN.md` §3.2, §4). A segment is lit while both its bit in the segment
 * latch and its digit's bit in the digit latch are 1. This file turns the two latches into the light
 * model's lit set (`../indicators.c`, included before it); the eye's integration is the light model's.
 *
 * The boards wire the latches differently, so the wiring is two tables:
 *   LDS_SEGMENT_BITS  eight latch bit numbers, for the segments a, b, c, d, e, f, g, dp in that order
 *   LDS_DIGIT_BITS    six latch bit numbers, for the digits from the rightmost (light group 0) leftwards
 *
 * The lights, as every trainer's panel description numbers them: digit d (0 = the rightmost) segment s
 * (0..7 = a..g, dp) is light d * 8 + s, 0-47. A board's own lights (an LED) come after 47: it adds them to
 * the bitmap through `LDS_EXTRA_LIGHTS(bitmap)` (optional) before the set goes to the light model.
 *
 * The including core defines, before including this file:
 *   LDS_SEGMENT_BITS, LDS_DIGIT_BITS   the tables, as brace initialisers
 *   LDS_FRAME_TACTS()                  the current frame's tact counter
 *   LDS_EXTRA_LIGHTS(bitmap)           optional
 */

#ifndef LDS_SEGMENT_BITS
#error "Define LDS_SEGMENT_BITS before including latch-display.c"
#endif
#ifndef LDS_DIGIT_BITS
#error "Define LDS_DIGIT_BITS before including latch-display.c"
#endif
#ifndef LDS_EXTRA_LIGHTS
#define LDS_EXTRA_LIGHTS(bitmap) ((void)0)
#endif

#define LDS_DIGITS 6u

static const uint8_t ldsSegmentBits[8] = LDS_SEGMENT_BITS;
static const uint8_t ldsDigitBits[LDS_DIGITS] = LDS_DIGIT_BITS;

/* The segment latch in panel order: bit s = segment s (a..g, dp) */
static inline uint8_t ldsPanelSegments(uint8_t segmentLatch) {
  uint8_t out = 0u;
  for (uint32_t s = 0u; s < 8u; s++) {
    if ((segmentLatch >> ldsSegmentBits[s]) & 1u) out |= (uint8_t)(1u << s);
  }
  return out;
}

/* The lit set from the two latches, given to the light model at the current frame tact */
static void ldsUpdate(uint8_t segmentLatch, uint8_t digitLatch) {
  uint32_t bitmap[IND_WORDS];
  for (uint32_t w = 0u; w < IND_WORDS; w++) bitmap[w] = 0u;
  const uint8_t segments = ldsPanelSegments(segmentLatch);
  if (segments != 0u) {
    for (uint32_t d = 0u; d < LDS_DIGITS; d++) {
      if ((digitLatch >> ldsDigitBits[d]) & 1u) {
        const uint32_t light = d * 8u;
        bitmap[light / 32u] |= (uint32_t)segments << (light % 32u);
      }
    }
  }
  LDS_EXTRA_LIGHTS(bitmap);
  indSetLit(bitmap, LDS_FRAME_TACTS());
}
