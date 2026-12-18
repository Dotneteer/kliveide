import type { KeyCodeSet } from "@emu/abstractions/IGenericKeyboardDevice";

/**
 * The 20 keys of the Southern Cross keypad, numbered by the code the 74C923 encoder puts on 86h bits
 * 0-4 when the key is pressed (RP §6, the monitor's key table): 0-F are the hex digits, then Fn, AD,
 * + and -. RESET is not on the encoder: it pulls /RESET (D8).
 */
export const ScKeyCode: KeyCodeSet = {
  N0: 0x00,
  N1: 0x01,
  N2: 0x02,
  N3: 0x03,
  N4: 0x04,
  N5: 0x05,
  N6: 0x06,
  N7: 0x07,
  N8: 0x08,
  N9: 0x09,
  A: 0x0a,
  B: 0x0b,
  C: 0x0c,
  D: 0x0d,
  E: 0x0e,
  F: 0x0f,
  Fn: 0x10,
  Ad: 0x11,
  Plus: 0x12,
  Minus: 0x13,
  Reset: 0x20
};

/** The first code that is not a key of the encoder */
export const SC_FIRST_SWITCH_KEY = 0x20;
