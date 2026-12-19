/*
 * The keypad: the MM74C923 encoder, the trainers' shared model (`common/wasm/trainer/mm74c923.c`), wired as
 * the TEC-1 wires it (`dev/research/tec-1/README.md` §6; plan §3.3, D8):
 *
 * - DA goes through an inverter (4049 pin 15) to /NMI: DA's rising edge is /NMI's falling edge, so every key
 *   the encoder accepts raises one NMI. Key-up raises none (DA falls).
 * - The code reaches D0-D4 when port 0 is read (`tec1-ports.c`). Shift and the JMON resistor are the board's.
 *
 * TEC1_KEY_DEBOUNCE_MS is an ASSUMPTION (open question Q6), kept in `common/wasm/trainer/tec1-family.h` with the
 * TEC-1G: the KBM capacitor is 1 uF (TE10 p66; MAME), and TN-KBD reads the datasheet as about 10 ms. The delay comes from the encoder's own RC, not the CPU clock, so
 * it is counted in T-states of the current clock.
 *
 * RESET is not on the encoder: it pulls /RESET (`tec1ResetLine`). The encoder is not reset by it.
 */

#include "../../../common/wasm/trainer/tec1-family.h"

#define KPD_EXPORT_PREFIX tec1
#define KPD_DEBOUNCE_TACTS (tec1ClockFrequency / 1000u * TEC1_KEY_DEBOUNCE_MS)
#define KPD_ON_DA_CHANGED(da) \
  do { \
    if (da) cpu.sigNmi = 1u; \
  } while (0)
#include "../../../common/wasm/trainer/mm74c923.c"
