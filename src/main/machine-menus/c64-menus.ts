import type { MachineMenuItem, MachineMenuRenderer } from "@common/machines/info-types";

import { MC_C64_PAL_BLEND } from "@common/machines/constants";
import { getModelConfig } from "@common/machines/machine-registry";
import { t } from "@common/i18n/i18n";
import { mainStore } from "@main/main-store";
import { saveKliveProject } from "@main/projects";
import { logEmuEvent, setMachineType } from "@main/registeredMachines";
import { incMenuVersionAction } from "@state/actions";

/**
 * The Commodore 64's hardware items (`dev/plans/commodore/C64.md` §4): the palette stage's PAL delay line
 * (`MC_C64_PAL_BLEND`), which averages each pixel's colour with the line above it as a PAL television does.
 * Switching it restarts the machine with the new configuration, as the Enterprise's palette switch does.
 */
export const c64HardwareRenderer: MachineMenuRenderer = (_windowInfo, _machine, model, config) => {
  const effective = config ?? mainStore.getState()?.emulatorState?.config ?? model?.config;
  const blend = effective?.[MC_C64_PAL_BLEND] === true;
  const items: MachineMenuItem[] = [
    { type: "separator" },
    {
      id: "c64_pal_blend",
      label: t("menu.c64.palBlend"),
      type: "checkbox",
      checked: blend,
      click: async () => {
        await setC64Config(MC_C64_PAL_BLEND, blend ? undefined : true, blend ? "PAL delay line off" : "PAL delay line on");
      }
    }
  ];
  return items;
};

/** Sets one configuration key (undefined: the default) and restarts the machine with it */
async function setC64Config(key: string, value: unknown, event: string): Promise<void> {
  const emulatorState = mainStore.getState()?.emulatorState;
  const machineId = emulatorState?.machineId;
  const modelId = emulatorState?.modelId;
  if (!machineId) return;
  const config = { ...(emulatorState?.config ?? getModelConfig(machineId, modelId) ?? {}) };
  if (value === undefined) delete config[key];
  else config[key] = value;
  await setMachineType(machineId, modelId, config);
  mainStore.dispatch(incMenuVersionAction());
  await saveKliveProject();
  await logEmuEvent(event);
}
