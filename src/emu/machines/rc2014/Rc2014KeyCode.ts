import type { KeyCodeSet } from "@emu/abstractions/IGenericKeyboardDevice";
import type { KeyMapping } from "@abstractions/KeyMapping";

/** The backplane's RESET button. The keyboard is the terminal's, which sends characters (plan §3.4) */
export const Rc2014KeyCode: KeyCodeSet = { Reset: 0 };

/** No key of the PC keyboard is a button of the kit */
export const rc2014KeyMappings: KeyMapping = {};
