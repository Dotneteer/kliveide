import type { KeyMapping } from "@abstractions/KeyMapping";

import { TEC1G_PC_KEYS } from "./Tec1gKeyCode";

/**
 * The host keyboard on the TEC-1G (`dev/plans/TEC1G_PLAN.md` §3.6, D12): every PC key the 1G takes is one `PC_` key,
 * which the machine sends to the hex pad, the matrix or the joystick by the board's CONFIG K and joystick settings
 * (`TEC1G_PC_KEYS`), so one PC keyboard drives two key matrices with no conflict. F12 is RESET in both.
 */
export const tec1gKeyMappings: KeyMapping = {
  ...Object.fromEntries(TEC1G_PC_KEYS.map((k) => [k.code, `PC_${k.code}`])),
  F12: "Reset"
};
