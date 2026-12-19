/*
 * The TEC-1 family's front end, shared by the TEC-1 core (`tec1/wasm/tec1/`) and the TEC-1G core
 * (`tec1g/wasm/tec1g/`): the 1G keeps it bit for bit (`dev/research/tec-1g/README.md` §14; `dev/plans/TEC1G_PLAN.md`
 * §4.2 G1). A header of constants only: it defines no statics, so moving them here changes neither core's layout.
 *
 * The segment latch is wired a0 f1 g2 b3 dp4 c5 e6 d7 (`dev/research/tec-1/README.md` §5, derived from MON-1's font
 * at 015F and its DP at 00FA; MAME and TN-IO agree); the table lists, for a, b, c, d, e, f, g, dp, the latch bits
 * 0, 3, 5, 7, 6, 1, 2, 4. Digit latch bit 0 is the rightmost digit. The 1G's U16/U17 are wired the same (1G RP §7.1).
 *
 * TEC1_KEY_DEBOUNCE_MS is an ASSUMPTION (TEC-1 open question Q6, TEC-1G Q12): the KBM capacitor is 1 uF on both
 * boards (TE10 p66; MAME; the 1G's C7, 1G RP §6.1), and TN-KBD reads the datasheet as about 10 ms.
 */
#ifndef TEC1_FAMILY_H
#define TEC1_FAMILY_H

#define TEC1_FAMILY_SEGMENT_BITS { 0u, 3u, 5u, 7u, 6u, 1u, 2u, 4u }
#define TEC1_FAMILY_DIGIT_BITS { 0u, 1u, 2u, 3u, 4u, 5u }
#define TEC1_KEY_DEBOUNCE_MS 10u

#endif
