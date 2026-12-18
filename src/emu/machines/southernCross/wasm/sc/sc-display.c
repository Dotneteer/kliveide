/*
 * The six digits and the HALT LED, through the shared light model (`common/wasm/indicators.c`;
 * `dev/plans/SOUTHERN_CROSS_PLAN.md` §3.2). A segment is lit while both its bit in the segment latch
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

/* The lit set from the latches and the HALT LED, given to the light model at the current frame tact */
static void scDisplayUpdate(void) {
  uint32_t bitmap[2] = { 0u, 0u };
  const uint8_t digits = scScanLatch & 0x3fu;
  for (uint32_t d = 0; d < 6u; d++) {
    if ((digits >> d) & 1u) {
      const uint32_t light = d * 8u;
      bitmap[light / 32u] |= (uint32_t)scSegmentLatch << (light % 32u);
    }
  }
  if (scHaltLit) bitmap[SC_LIGHT_HALT / 32u] |= 1u << (SC_LIGHT_HALT % 32u);
  indSetLit(bitmap, scFrameTacts);
}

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
