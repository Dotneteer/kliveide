/*
 * The six digits, through the shared light model (`common/wasm/indicators.c`) and the trainers' latch wiring
 * (`common/wasm/trainer/latch-display.c`). A segment is lit while both its bit in the segment latch (port 2)
 * and its digit's bit in the digit latch (port 1, bits 0-5) are 1 (RP §7).
 *
 * The TEC-1's segment latch is wired a0 f1 g2 b3 dp4 c5 e6 d7 (RP §5); the tables are the family's
 * (`common/wasm/trainer/tec1-family.h`, shared with the TEC-1G). Digit bit 0 is the rightmost.
 *
 * The lights, as the panel description numbers them (`tec1FrontPanel.ts`): digit d (d = 0 the rightmost)
 * segment s (a..g, dp) is light d * 8 + s, 0-47. The board has no other light.
 */

#include "../../../common/wasm/trainer/tec1-family.h"
#define LDS_SEGMENT_BITS TEC1_FAMILY_SEGMENT_BITS
#define LDS_DIGIT_BITS TEC1_FAMILY_DIGIT_BITS
#define LDS_FRAME_TACTS() tec1FrameTacts
#include "../../../common/wasm/trainer/latch-display.c"

static void tec1DisplayUpdate(void) { ldsUpdate(tec1SegmentLatch, tec1DigitLatch); }

static void tec1ResetDisplay(uint8_t powerOn) {
  if (powerOn) indReset();
  tec1DisplayUpdate();
}
