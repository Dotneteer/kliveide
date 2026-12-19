/*
 * The six digits, through the shared light model (`common/wasm/indicators.c`) and the trainers' latch wiring
 * (`common/wasm/trainer/latch-display.c`). A segment is lit while both its bit in the segment latch (port 2)
 * and its digit's bit in the digit latch (port 1, bits 0-5) are 1 (RP §7).
 *
 * The TEC-1's segment latch is wired a0 f1 g2 b3 dp4 c5 e6 d7 (RP §5, derived from MON-1's font at 015F and
 * its DP at 00FA; MAME and TN-IO agree), so the table lists, for a, b, c, d, e, f, g, dp, the latch bits
 * 0, 3, 5, 7, 6, 1, 2, 4. Digit bit 0 is the rightmost.
 *
 * The lights, as the panel description numbers them (`tec1FrontPanel.ts`): digit d (d = 0 the rightmost)
 * segment s (a..g, dp) is light d * 8 + s, 0-47. The board has no other light.
 */

#define LDS_SEGMENT_BITS { 0u, 3u, 5u, 7u, 6u, 1u, 2u, 4u }
#define LDS_DIGIT_BITS { 0u, 1u, 2u, 3u, 4u, 5u }
#define LDS_FRAME_TACTS() tec1FrameTacts
#include "../../../common/wasm/trainer/latch-display.c"

static void tec1DisplayUpdate(void) { ldsUpdate(tec1SegmentLatch, tec1DigitLatch); }

static void tec1ResetDisplay(uint8_t powerOn) {
  if (powerOn) indReset();
  tec1DisplayUpdate();
}
