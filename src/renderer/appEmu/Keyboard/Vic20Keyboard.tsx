import { useSelector } from "@renderer/core/RendererProvider";
import { CbmKeyboard } from "./CbmKeyboard";
import type { KeyboardApi } from "./KeyboardPanel";
import { VIC1001_KEYBOARD, VIC20_KEYBOARD } from "./vic20KeyboardModels";

type Props = { width: number; height: number; apiLoaded?: (api: KeyboardApi) => void };

/**
 * The VIC-20's keyboard, its colours from Evan-Amos's photo on Wikimedia Commons (File:Commodore-VIC-20-FL.jpg). The
 * VIC-1001's prints the graphics its own ROMs give; the kana of the real one's caps are not drawn.
 */
export const Vic20Keyboard = (props: Props) => {
  const japanese = useSelector((s) => s.emulatorState?.modelId === "vic1001");
  return (
    <CbmKeyboard {...props} model={japanese ? VIC1001_KEYBOARD : VIC20_KEYBOARD} colours="vic20" />
  );
};
