/*
 * The hex keypad: the MM74C923, the trainers' shared model (`common/wasm/trainer/mm74c923.c`), with the TEC-1's
 * debounce (`tec1-family.h`; the 1G's C7 is the TEC-1's 1 uF, RP §6.1, open question Q12). The 1G wires DA
 * differently from the TEC-1 (RP §6.1, §8; plan §3.6, D12):
 *
 * - DA is inverted to /KDA, which port 03h reads at bit 6 (0 = a key is down): MON3 polls it.
 * - /KDA reaches /NMI only through the jumper JP1 on "KB". On "HALT" the NMI comes from the CPU (`tec1g.c`); on
 *   None nothing raises it. With JP1 on KB, every key the encoder accepts raises one NMI, as on the TEC-1.
 *
 * RESET is not on the encoder; it pulls /RESET (`tec1gResetLine`). The encoder is not reset by it.
 */

#define KPD_EXPORT_PREFIX tec1g
#define KPD_DEBOUNCE_TACTS (tec1gClockFrequency / 1000u * TEC1_KEY_DEBOUNCE_MS)
#define KPD_ON_DA_CHANGED(da) \
  do { \
    if ((da) && tec1gNmiSource == TEC1G_NMI_KEYPAD) cpu.sigNmi = 1u; \
  } while (0)
#include "../../../common/wasm/trainer/mm74c923.c"
