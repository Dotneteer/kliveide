/*
 * The six digits and the HALT LED, through the shared light model (`common/wasm/indicators.c`;
 * `dev/plans/SOUTHERN_CROSS_PLAN.md` §3.2) and the trainers' latch wiring
 * (`common/wasm/trainer/latch-display.c`). A segment is lit while both its bit in the segment latch
 * (84h, bit 0..7 = a..g, dp) and its digit's bit in the scan latch (85h, bits 0-5) are 1 (RP §7). The
 * HALT LED (R33's LED2) is lit while the CPU is halted (assumed on /HALT alone, Q9).
 *
 * The lights, as the panel description numbers them (`scFrontPanel.ts`):
 *   digit d (scan bit d; d = 0 is the rightmost) segment s  ->  light d * 8 + s, 0-47
 *   the HALT LED                                            ->  light 48
 */

#define SC_LIGHT_HALT 48u

/* Whether the HALT LED is lit, as the light model last heard */
static uint8_t scHaltLit;

#define LDS_SEGMENT_BITS { 0u, 1u, 2u, 3u, 4u, 5u, 6u, 7u }
#define LDS_DIGIT_BITS { 0u, 1u, 2u, 3u, 4u, 5u }
#define LDS_FRAME_TACTS() scFrameTacts
#define LDS_EXTRA_LIGHTS(bitmap) \
  do { \
    if (scHaltLit) (bitmap)[SC_LIGHT_HALT / 32u] |= 1u << (SC_LIGHT_HALT % 32u); \
  } while (0)
#include "../../../common/wasm/trainer/latch-display.c"

/* The lit set from the latches and the HALT LED, given to the light model at the current frame tact */
static void scDisplayUpdate(void) { ldsUpdate(scSegmentLatch, scScanLatch); }

/* After every instruction: the HALT LED follows the CPU (a compare, and an update only on a change) */
static inline void scDisplayCheckHalt(void) {
  if (cpu.halted != scHaltLit) {
    scHaltLit = cpu.halted;
    scDisplayUpdate();
  }
}

static void scResetDisplay(uint8_t powerOn) {
  if (powerOn) indReset();
  scHaltLit = cpu.halted;
  scDisplayUpdate();
}
