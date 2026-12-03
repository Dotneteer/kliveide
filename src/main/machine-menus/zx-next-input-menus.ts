import type { MachineMenuItem, MachineMenuRenderer } from "@common/machines/info-types";

import { JOYSTICK_BINDINGS_DIALOG } from "@common/messaging/dialog-ids";
import { getEmuApi } from "@common/messaging/MainToEmuMessenger";
import {
  JOYSTICK_SIDE_LABELS,
  JOYSTICK_SIDES,
  JOYSTICK_SOURCES,
  normalizeJoystickBindings,
  type JoystickSide
} from "@common/settings/joystick-bindings";
import { SETTING_EMU_JOYSTICK_BINDINGS } from "@common/settings/setting-const";
import { logEmuEvent } from "@main/registeredMachines";
import { getSettingValue, setSettingValue } from "@main/settings-utils";
import { t } from "@common/i18n/i18n";
import { englishLabel, withLabels } from "@common/i18n/labels";
import type { MessageKey } from "@common/i18n/keys.generated";
import { englishSide } from "@common/settings/joystick-bindings";

/**
 * The joystick modes NextReg `$05` offers, in its own 3-bit encoding.
 *
 * Only the first two of each pair reach a port; the rest press keys through the joymap inside the
 * core. The host binds pins either way, so this list changes what the machine *does* with them, not
 * what Klive sends.
 */
const JOYSTICK_MODES = withLabels<{ labelKey: MessageKey; value: number }>([
  { labelKey: "menu.next.joystickMode.sinclair2", value: 0 },
  { labelKey: "menu.next.joystickMode.kempston1", value: 1 },
  { labelKey: "menu.next.joystickMode.cursor", value: 2 },
  { labelKey: "menu.next.joystickMode.sinclair1", value: 3 },
  { labelKey: "menu.next.joystickMode.kempston2", value: 4 },
  { labelKey: "menu.next.joystickMode.md1", value: 5 },
  { labelKey: "menu.next.joystickMode.md2", value: 6 },
  { labelKey: "menu.next.joystickMode.userDefined", value: 7 }
]);

/**
 * The Machine | Joystick submenu.
 *
 * Two independent things per connector, and the difference matters:
 *
 * - **Mode** is the *machine's* state (NextReg `$05`). Choosing one writes that register, exactly
 *   as a program would - and NextZXOS rewrites it from its own configuration when it boots, so a
 *   mode picked beforehand will not survive. The label says so rather than pretending otherwise.
 * - **Source** is Klive's: which host device drives the connector's pins. It is independent of the
 *   mode, because the pins mean whatever `$05` says they mean.
 */
export const joystickMenuRenderer: MachineMenuRenderer = () => {
  const bindings = normalizeJoystickBindings(getSettingValue(SETTING_EMU_JOYSTICK_BINDINGS));

  const sideMenu = (side: JoystickSide): MachineMenuItem => ({
    id: `zx_next_joy_${side}`,
    label: JOYSTICK_SIDE_LABELS[side],
    submenu: [
      {
        id: `zx_next_joy_${side}_source`,
        label: t("menu.next.drivenBy"),
        submenu: JOYSTICK_SOURCES.map((option) => ({
          id: `zx_next_joy_${side}_source_${option.value}`,
          label: option.label,
          type: "radio",
          checked: bindings[side].source === option.value,
          click: async () => {
            setSettingValue(SETTING_EMU_JOYSTICK_BINDINGS, {
              ...bindings,
              [side]: { ...bindings[side], source: option.value }
            });
            await logEmuEvent(`${englishSide(side)}: ${englishLabel(option).toLowerCase()}`);
          }
        }))
      },
      {
        id: `zx_next_joy_${side}_mode`,
        // --- Not a setting: this writes the machine's own register, and the machine may write it
        // --- back. Naming that in the label is cheaper than a support question.
        label: t("menu.next.setMachineMode"),
        submenu: JOYSTICK_MODES.map((mode) => ({
          id: `zx_next_joy_${side}_mode_${mode.value}`,
          label: mode.label,
          click: async () => {
            await getEmuApi().issueMachineCommand("custom", `joystickMode:${side}:${mode.value}`);
            await logEmuEvent(`${englishSide(side)} mode set to ${englishLabel(mode)}`);
          }
        }))
      }
    ]
  });

  return [
    {
      id: "zx_next_joystick",
      label: t("menu.next.joystick"),
      submenu: [
        ...JOYSTICK_SIDES.map(sideMenu),
        { type: "separator" },
        {
          id: "zx_next_joy_bindings",
          label: t("menu.joystick.configureBindings"),
          click: async () => {
            await getEmuApi().displayDialog(JOYSTICK_BINDINGS_DIALOG);
          }
        }
      ]
    },
    { type: "separator" }
  ];
};
