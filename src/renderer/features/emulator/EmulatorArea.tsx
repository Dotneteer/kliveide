import { SplitPanel } from "@controls/SplitPanel";
import { EmulatorPanel } from "./EmulatorPanel";
import { useDispatch, useGlobalSetting, useSelector } from "@renderer/core/RendererProvider";
import { KeyboardApi, KeyboardPanel } from "@renderer/appEmu/Keyboard/KeyboardPanel";
import styles from "./EmulatorArea.module.scss";
import { useLayoutEffect, useRef } from "react";
import {
  SETTING_EMU_KEYBOARD_HEIGHT,
  SETTING_EMU_KEYBOARD_HEIGHTS,
  SETTING_EMU_SHOW_KEYBOARD
} from "@common/settings/setting-const";
import { useMainApi } from "@renderer/core/MainApi";
import { incProjectFileVersionAction } from "@common/state/actions";
import { isHeightMap, keyboardHeightFor } from "./keyboardHeight";
import { machineHasKeyboard } from "@common/machines/machineHasKeyboard";

export const EmulatorArea = () => {
  const dispatch = useDispatch();
  const mainApi = useMainApi();

  const keyboardVisible = useGlobalSetting(SETTING_EMU_SHOW_KEYBOARD);
  const lastKeyboardHeight = useGlobalSetting(SETTING_EMU_KEYBOARD_HEIGHT);
  const keyboardHeights = useGlobalSetting(SETTING_EMU_KEYBOARD_HEIGHTS);

  let api = useRef<KeyboardApi>();

  const machineType = useSelector((s) => s.emulatorState?.machineId);
  const modelId = useSelector((s) => s.emulatorState?.modelId);
  // --- A model without a keyboard (the C64GS, 8c) shows none
  const config = useSelector((s) => s.emulatorState?.config);
  const hasKeyboard = machineHasKeyboard(machineType, modelId, config);
  const keyboardPanelHeight = keyboardHeightFor(keyboardHeights, machineType, lastKeyboardHeight);

  return (
    <div className={styles.emulatorArea}>
      <SplitPanel
        primaryLocation="bottom"
        initialPrimarySize={keyboardPanelHeight}
        primaryVisible={!!keyboardVisible && hasKeyboard}
        secondaryVisible={true}
        minSize={120}
        onPrimarySizeUpdateCompleted={(size: string) => {
          (async () => {
            // --- Kept for this machine, and as the starting height for machines not yet adjusted
            if (machineType) {
              await mainApi.setGlobalSettingsValue(SETTING_EMU_KEYBOARD_HEIGHTS, {
                ...(isHeightMap(keyboardHeights) ? keyboardHeights : {}),
                [machineType]: size
              });
            }
            await mainApi.setGlobalSettingsValue(SETTING_EMU_KEYBOARD_HEIGHT, size);
            dispatch(incProjectFileVersionAction());
          })();
        }}
      >
        <KeyboardPanel
          machineType={machineType}
          apiLoaded={(kbApi) => {
            api.current = kbApi;
          }}
        />
        <EmulatorPanel
          keyStatusSet={(code, down) => {
            api.current?.signKeyStatus(code, down);
          }}
        />
      </SplitPanel>
    </div>
  );
};
