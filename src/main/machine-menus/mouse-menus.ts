import type { MachineMenuItem, MachineMenuRenderer } from "@common/machines/info-types";

import { t } from "@common/i18n/i18n";
import { englishLabel } from "@common/i18n/labels";
import {
  MOUSE_POINTER_DISPLAYS,
  MOUSE_SENSITIVITIES,
  normalizeMousePointerDisplay,
  normalizeMouseSensitivity
} from "@common/settings/mouse-capture";
import {
  SETTING_EMU_MOUSE_CAPTURE,
  SETTING_EMU_MOUSE_SENSITIVITY,
  SETTING_EMU_MOUSE_SHOW_POINTER
} from "@common/settings/setting-const";
import { logEmuEvent } from "@main/registeredMachines";
import { getSettingValue, setSettingValue } from "@main/settings-utils";

/**
 * The Machine › Input › Mouse submenu, for every machine whose devices the captured host mouse drives (the ZX
 * Spectrum Next's Kempston mouse, the C64's paddles and 1351).
 *
 * This is where the mouse feature is switched on at all, which is why it exists this early: with
 * capture off by default, and with it off the toolbar button is disabled and Ctrl+M does nothing,
 * so nothing else in the app can flip the setting.
 *
 * **It cannot capture the mouse, only arm it.** Pointer lock needs the transient activation of a
 * real DOM event in the emulator renderer, and a menu click runs in the main process and arrives
 * over IPC with none. The capture itself is the toolbar button or Ctrl+M.
 *
 * The menu is rebuilt on every store change, so `checked` follows the settings without any
 * bookkeeping here.
 */
export const mouseMenuRenderer: MachineMenuRenderer = () => {
  const captureEnabled = !!getSettingValue(SETTING_EMU_MOUSE_CAPTURE);
  const pointerDisplay = normalizeMousePointerDisplay(getSettingValue(SETTING_EMU_MOUSE_SHOW_POINTER));
  const sensitivity = normalizeMouseSensitivity(getSettingValue(SETTING_EMU_MOUSE_SENSITIVITY));

  const pointerItems: MachineMenuItem[] = MOUSE_POINTER_DISPLAYS.map((option) => ({
    id: `mouse_pointer_${option.value}`,
    label: option.label,
    type: "radio",
    checked: pointerDisplay === option.value,
    enabled: captureEnabled,
    click: async () => {
      setSettingValue(SETTING_EMU_MOUSE_SHOW_POINTER, option.value);
      await logEmuEvent(`Captured pointer shown: ${englishLabel(option).toLowerCase()}`);
    }
  }));

  const sensitivityLabel =
    MOUSE_SENSITIVITIES.find((o) => o.value === sensitivity)?.label ?? `${sensitivity}x`;

  const sensitivityItems: MachineMenuItem[] = MOUSE_SENSITIVITIES.map((option) => ({
    id: `mouse_sensitivity_${option.value}`,
    label: option.label,
    type: "radio",
    checked: sensitivity === option.value,
    enabled: captureEnabled,
    click: async () => {
      setSettingValue(SETTING_EMU_MOUSE_SENSITIVITY, option.value);
      await logEmuEvent(`Mouse sensitivity set to ${englishLabel(option)}`);
    }
  }));

  return [
    {
      id: "mouse",
      label: t("menu.mouse.submenu"),
      submenu: [
        {
          id: "mouse_capture",
          label: t("menu.mouse.capture"),
          type: "checkbox",
          checked: captureEnabled,
          click: async () => {
            setSettingValue(SETTING_EMU_MOUSE_CAPTURE, !captureEnabled);
            await logEmuEvent(
              captureEnabled
                ? "Mouse capture disabled"
                : "Mouse capture enabled - press Ctrl+M or use the toolbar button"
            );
          }
        },
        {
          id: "mouse_show_pointer",
          label: t("menu.mouse.showCapturedPointer"),
          enabled: captureEnabled,
          submenu: pointerItems
        },
        { type: "separator" },
        {
          id: "mouse_sensitivity",
          // --- The current rung is in the label: a bare "Sensitivity" gives no hint that there is
          // --- anything to adjust, and this is the first thing reached for when the pointer feels
          // --- wrong. Note it scales the hand, not the machine's own DPI, so it moves Klive's
          // --- indicator and the machine's pointer together and cannot change the ratio between
          // --- them - on the Next, NextReg $0A is what sets that.
          label: t("menu.mouse.sensitivity", { level: sensitivityLabel }),
          enabled: captureEnabled,
          submenu: sensitivityItems
        }
      ]
    },
    { type: "separator" }
  ];
};
