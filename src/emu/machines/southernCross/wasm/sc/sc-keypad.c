/*
 * The keypad: the MM74C923 encoder (IC9) and its buffer, port 86h (`dev/research/southern-cross/README.md`
 * §5-§6; plan §3.3, D7). The encoder is the trainers' shared model (`common/wasm/trainer/mm74c923.c`); this
 * file is the Southern Cross's wiring of it.
 *
 * - The buffer reads bits 0-4 = the latched code, bit 5 = DA, bit 6 = 1 (the 100K pull-up), bit 7 = serial
 *   RX idle (1, Q7). Nothing drives INT or NMI: the monitor polls DA.
 *
 * SC_KEY_DEBOUNCE_TACTS is an ASSUMPTION (research pack Q4): the board's KBM capacitor (C10, 3.3 uF) and
 * the datasheet's formula set the real delay, which has not been measured. The plan asks for "a named
 * constant of a few ms"; 5 ms at 4 MHz. It counts CPU T-states, so it scales with the SLOW clock.
 *
 * RESET is not on the encoder: it pulls /RESET (`scResetLine` in sc.c). The encoder is not reset by it.
 */

#define SC_KEY_DEBOUNCE_TACTS 20000u

#define KPD_EXPORT_PREFIX sc
#define KPD_DEBOUNCE_TACTS SC_KEY_DEBOUNCE_TACTS
#include "../../../common/wasm/trainer/mm74c923.c"

static inline uint8_t scReadKeyBuffer(void) {
  return (uint8_t)((kpdCode & 0x1fu) | (kpdDa ? 0x20u : 0x00u) | 0x40u | SC_SERIAL_RX_IDLE);
}
