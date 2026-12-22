import type { KeyCodeSet } from "@emu/abstractions/IGenericKeyboardDevice";
import type { KeyMapping } from "@abstractions/KeyMapping";

/** The board's two buttons (RP §10). Its keyboard is the terminal's, which sends characters (plan §3.2) */
export const Mbc2KeyCode: KeyCodeSet = { User: 0, Reset: 1 };

/** No key of the PC keyboard is a button of the board */
export const mbc2KeyMappings: KeyMapping = {};
