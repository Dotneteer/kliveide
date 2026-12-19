/*
 * The 1G's lights, through the shared light model (`common/wasm/indicators.c`) and the trainers' latch wiring
 * (`common/wasm/trainer/latch-display.c`) with the TEC-1 family's tables (`tec1-family.h`; RP §7.1, §14).
 *
 * The lights, as the panel description numbers them (`tec1gFrontPanel.ts`):
 *   0-47   digit d (d = 0 the rightmost, digit latch bit d) segment s (a..g, dp): d * 8 + s
 *   48-50  the left "disco" RGB LED L4: red, green, blue
 *   51-53  the right disco LED L5: red, green, blue
 *   54-61  the STATUS bar, system latch bits 0-7 (bit 0 shows /SHADOW, active low: lit while the bit is 0)
 *   62     HALT
 *   63     the speaker LED
 *
 * The disco LEDs are a seventh digit (RP §7.1): Q3's base is digit latch bit 6 (Q7), and their anodes are segment
 * lines: L4 R = a, G = f, B = g; L5 R = dp, G = c, B = e (SCH L4, L5, Q3). Bit 6 is also the serial TX line, so the
 * LEDs flicker while MON3 sends.
 */

#define TEC1G_LIGHT_DISCO 48u
#define TEC1G_LIGHT_BAR 54u
#define TEC1G_LIGHT_HALT 62u
#define TEC1G_LIGHT_SPEAKER 63u

/* Whether the HALT LED is lit, as the light model last heard */
static uint8_t tec1gHaltLit;

static inline void tec1gSetLight(uint32_t *bitmap, uint32_t light) { bitmap[light / 32u] |= 1u << (light % 32u); }

static void tec1gExtraLights(uint32_t *bitmap) {
  if (tec1gDigitLatch & 0x40u) {
    /* a f g dp c e: segment latch bits 0 1 2 4 5 6 */
    static const uint8_t discoBits[6] = { 0u, 1u, 2u, 4u, 5u, 6u };
    for (uint32_t i = 0u; i < 6u; i++) {
      if ((tec1gSegmentLatch >> discoBits[i]) & 1u) tec1gSetLight(bitmap, TEC1G_LIGHT_DISCO + i);
    }
  }
  const uint8_t bar = (uint8_t)(tec1gSystemLatch ^ TEC1G_LATCH_SHADOW_OFF);
  for (uint32_t b = 0u; b < 8u; b++) {
    if ((bar >> b) & 1u) tec1gSetLight(bitmap, TEC1G_LIGHT_BAR + b);
  }
  if (tec1gHaltLit) tec1gSetLight(bitmap, TEC1G_LIGHT_HALT);
  if (tec1gDigitLatch & 0x80u) tec1gSetLight(bitmap, TEC1G_LIGHT_SPEAKER);
}

#define LDS_SEGMENT_BITS TEC1_FAMILY_SEGMENT_BITS
#define LDS_DIGIT_BITS TEC1_FAMILY_DIGIT_BITS
#define LDS_FRAME_TACTS() tec1gFrameTacts
#define LDS_EXTRA_LIGHTS(bitmap) tec1gExtraLights(bitmap)
#include "../../../common/wasm/trainer/latch-display.c"

static void tec1gDisplayUpdate(void) { ldsUpdate(tec1gSegmentLatch, tec1gDigitLatch); }

/* After every instruction: the HALT LED follows the CPU (a compare, and an update only on a change) */
static inline void tec1gDisplayCheckHalt(void) {
  if (cpu.halted != tec1gHaltLit) {
    tec1gHaltLit = cpu.halted;
    tec1gDisplayUpdate();
  }
}

static void tec1gResetDisplay(uint8_t powerOn) {
  if (powerOn) indReset();
  tec1gHaltLit = cpu.halted;
  tec1gDisplayUpdate();
}
