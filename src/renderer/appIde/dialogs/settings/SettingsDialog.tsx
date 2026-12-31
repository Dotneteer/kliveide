import { useEffect, useMemo, useRef } from "react";

import type { SettingsDialogData } from "@common/settings/settings-dialog";
import { Modal } from "@renderer/controls/Modal";
import { useT } from "@common/i18n/useT";
import { useMainApi } from "@renderer/core/MainApi";
import { useSelector } from "@renderer/core/RendererProvider";
import { useController, useViewModel } from "@renderer/mvc";
import { SettingsController, type SettingsPorts } from "./SettingsController";
import type { SettingsEnvironment } from "./SettingsModel";
import { SettingsView } from "./SettingsView";

export type SettingsDialogResult = undefined;

type Props = {
  data?: SettingsDialogData;
  onClose: () => void;
};

/**
 * Klive › Settings… / File › Settings… (`dev/plans/MENU_REDESIGN_PLAN.md` §4).
 *
 * Wiring only: the rules live in `SettingsModel` / `SettingsViewModel` / `SettingsController`.
 * Opens in whichever window has the focus, so both dialog registries render it.
 */
export const SettingsDialog = ({ data, onClose }: Props) => {
  const mainApi = useMainApi();
  const t = useT();
  const appState = useSelector((s) => s);
  const tone = appState?.theme === "light" ? "light" : "dark";
  const env = useMemo<SettingsEnvironment>(
    () => ({
      appState,
      platform: { isWindows: !!appState?.isWindows, uiLanguage: appState?.uiLanguage }
    }),
    [appState]
  );

  // --- The controller keeps the ports it was built with, so read the close callback through a ref
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const controller = useController(() => {
    const ports: SettingsPorts = {
      setSetting: (settingId, value) => mainApi.setGlobalSettingsValue(settingId, value),
      runAction: (actionId, value) => mainApi.runUiAction(actionId, value),
      close: () => onCloseRef.current(),
      pageShown: (page) => void mainApi.runUiAction("settings:page-shown", page)
    };
    return new SettingsController(ports, data?.page, env);
  });
  const vm = useViewModel(controller);

  useEffect(() => {
    void controller.dispatch({ type: "environmentChanged", env });
  }, [controller, env]);

  return (
    <Modal
      title={t("settings.title")}
      iconName="settings-gear"
      isOpen={true}
      width={860}
      onClose={() => {
        // --- Escape closes the dialog without the text field losing the focus first
        void controller.dispatch({ type: "textCommitted" });
        onClose();
      }}
      primaryLabel={t("common.button.close")}
      onPrimaryClicked={async () => false}
      secondaryLabel={t("settings.reset")}
      secondaryVisible={true}
      secondaryEnabled={vm.resetEnabled}
      onSecondaryClicked={async () => {
        await controller.dispatch({ type: "resetPageRequested" });
        return true;
      }}
      cancelVisible={false}
      initialFocus="none"
    >
      <SettingsView vm={vm} tone={tone} dispatch={(intent) => void controller.dispatch(intent)} />
    </Modal>
  );
};
