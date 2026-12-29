import type { MachineMenuRenderer } from "@common/machines/info-types";

import { MC_VIC20_RAM } from "@common/machines/constants";
import { getModelConfig } from "@common/machines/machine-registry";
import { t } from "@common/i18n/i18n";
import { VIC20_RAM_PRESETS, vic20RamBlocks } from "@emu/machines/commodore/vic20/vic20MachineInfo";
import { mainStore } from "@main/main-store";
import { saveKliveProject } from "@main/projects";
import { logEmuEvent, setMachineType } from "@main/registeredMachines";
import { incMenuVersionAction } from "@state/actions";

const PRESET_LABELS = {
  none: "menu.vic20.ram.none",
  "3k": "menu.vic20.ram.3k",
  "8k": "menu.vic20.ram.8k",
  "16k": "menu.vic20.ram.16k",
  "24k": "menu.vic20.ram.24k",
  all: "menu.vic20.ram.all"
} as const;

/**
 * Machine › RAM Expansion (`dev/plans/commodore/VIC20.md`, D-9.2): the memory in the expansion port, one of the presets.
 * BASIC's start and the screen's place follow it, so a change restarts the machine with the new configuration. A
 * configuration with another combination of blocks (a project's) runs, with no preset checked.
 */
export const vic20RamMenuRenderer: MachineMenuRenderer = (_windowInfo, _machine, model, config) => {
  const effective = config ?? mainStore.getState()?.emulatorState?.config ?? model?.config;
  const fitted = vic20RamBlocks(effective?.[MC_VIC20_RAM]);
  return [
    {
      id: "vic20_ram",
      label: t("menu.vic20.ram"),
      submenu: VIC20_RAM_PRESETS.map(({ id, blocks }) => ({
        id: `vic20_ram_${id}`,
        label: t(PRESET_LABELS[id]),
        type: "radio" as const,
        checked: fitted === blocks,
        click: async () => {
          if (fitted !== blocks) await setVic20Ram(blocks, id);
        }
      }))
    }
  ];
};

/** Fits the RAM blocks (none: the default, not stored) and restarts the machine */
async function setVic20Ram(blocks: number, id: string): Promise<void> {
  const emulatorState = mainStore.getState()?.emulatorState;
  const machineId = emulatorState?.machineId;
  const modelId = emulatorState?.modelId;
  if (!machineId) return;
  const config = { ...(emulatorState?.config ?? getModelConfig(machineId, modelId) ?? {}) };
  if (blocks) config[MC_VIC20_RAM] = blocks;
  else delete config[MC_VIC20_RAM];
  await setMachineType(machineId, modelId, config);
  mainStore.dispatch(incMenuVersionAction());
  await saveKliveProject();
  // --- The log stays English (D9)
  await logEmuEvent(`RAM expansion: ${id}`);
}
