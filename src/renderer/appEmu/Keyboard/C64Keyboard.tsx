import { C64KeyCode } from "@emu/machines/commodore/c64/C64KeyCode";
import { CbmKeyboard } from "./CbmKeyboard";
import type { CbmKeyboardModel } from "./cbmKeyboardLayout";
import { C64_KEY_GLYPHS, C64_KEY_LEGENDS } from "./c64KeyLegends.generated";
import type { KeyboardApi } from "./KeyboardPanel";

export const C64_KEYBOARD: CbmKeyboardModel = {
  codes: C64KeyCode,
  legends: C64_KEY_LEGENDS,
  glyphs: C64_KEY_GLYPHS
};

type Props = { width: number; height: number; apiLoaded?: (api: KeyboardApi) => void };

/** The breadbin C64's keyboard, its colours from Evan-Amos's photo on Wikimedia Commons (File:Commodore-64-Computer-FL.jpg) */
export const C64Keyboard = (props: Props) => (
  <CbmKeyboard {...props} model={C64_KEYBOARD} colours="c64" />
);
