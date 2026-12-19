import type { KeyCodeSet } from "@emu/abstractions/IGenericKeyboardDevice";

import { Tec1KeyCode } from "../tec1/Tec1KeyCode";

/**
 * The TEC-1G's keys (`dev/plans/TEC1G_PLAN.md` §3.6): the hex keypad is the TEC-1's, the same 74C923 codes (RP §6.1);
 * Fn is the TEC-1B's Shift, on D5 (RP §5.2), so it keeps that code. The matrix keyboard's keys (milestone d) are
 * numbered from `TEC1G_FIRST_MATRIX_KEY`: 40h + row * 8 + column (RP §6.2).
 */
export const Tec1gKeyCode: KeyCodeSet = {
  ...Tec1KeyCode,
  Fn: Tec1KeyCode.Shift
};

/** The first code that is not a key of the encoder (RESET, Fn) */
export const TEC1G_FIRST_SWITCH_KEY = 0x20;
/** The first matrix key's code */
export const TEC1G_FIRST_MATRIX_KEY = 0x40;
