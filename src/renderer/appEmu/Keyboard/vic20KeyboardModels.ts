import { Vic20KeyCode } from "@emu/machines/commodore/vic20/Vic20KeyCode";
import type { CbmKeyboardModel } from "./cbmKeyboardLayout";
import {
  VIC1001_KEY_LEGENDS,
  VIC20_KEY_GLYPHS,
  VIC20_KEY_LEGENDS
} from "./vic20KeyLegends.generated";

export const VIC20_KEYBOARD: CbmKeyboardModel = {
  codes: Vic20KeyCode,
  legends: VIC20_KEY_LEGENDS,
  glyphs: VIC20_KEY_GLYPHS
};

/**
 * The VIC-1001's: its character ROM has a yen sign for the pound, and its KERNAL gives C= the graphic SHIFT gives on most
 * keys and types nothing for CTRL and 9 (reverse on is CTRL and R there)
 */
export const VIC1001_KEYBOARD: CbmKeyboardModel = {
  ...VIC20_KEYBOARD,
  legends: VIC1001_KEY_LEGENDS,
  main: { Pound: "¥" },
  noColour: ["N9"]
};
