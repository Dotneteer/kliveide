import type { KeyCodeSet } from "@emu/abstractions/IGenericKeyboardDevice";

/**
 * The 20 keys of the TEC-1 keypad, numbered by the code the 74C923 encoder puts on port 0 bits 0-4 (RP §6;
 * TE10 p62; MON-1 00A3-00B2): 0-F are the hex digits, then +, -, GO and AD. The Southern Cross differs
 * (Fn 10h, AD 11h, + 12h, - 13h). RESET and Shift are not on the encoder: RESET pulls /RESET, Shift pulls
 * D5 low during a port 0 read (1B on).
 */
export const Tec1KeyCode: KeyCodeSet = {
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
  Plus: 0x10,
  Minus: 0x11,
  Go: 0x12,
  Ad: 0x13,
  Reset: 0x20,
  Shift: 0x21
};

/** The first code that is not a key of the encoder */
export const TEC1_FIRST_SWITCH_KEY = 0x20;
