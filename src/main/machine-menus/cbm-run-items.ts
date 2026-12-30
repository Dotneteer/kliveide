import type { MachineMenuItem } from "@common/machines/info-types";

import {
  cbmRunAsCartridgeSetting,
  cbmRunFromDiskSetting,
  cbmRunsAsCartridge,
  cbmRunsFromDisk,
  type CbmRunMachine
} from "@common/commodore/programFiles";
import { t } from "@common/i18n/i18n";
import { mainStore } from "@main/main-store";
import { saveKliveProject } from "@main/projects";
import { logEmuEvent } from "@main/registeredMachines";
import { applyProjectSettingAction, incMenuVersionAction } from "@state/actions";

/*
 * How Run and Debug start the build on the Commodore machines: typed at READY by default, loaded from drive 8, or started
 * from the expansion port. Saved with the project, each machine under its own setting.
 */

/** Machine › Disks › Run from Disk (IDE_INTEGRATION.md step 7l) */
export function runFromDiskItem(machine: CbmRunMachine): MachineMenuItem {
  return runItem(machine, "disk", cbmRunsFromDisk(machine, mainStore.getState()?.projectSettings));
}

/** Machine › Cartridge › Run as Cartridge (IDE_INTEGRATION.md step 7n) */
export function runAsCartridgeItem(machine: CbmRunMachine): MachineMenuItem {
  return runItem(machine, "cartridge", cbmRunsAsCartridge(machine, mainStore.getState()?.projectSettings));
}

function runItem(machine: CbmRunMachine, way: "disk" | "cartridge", on: boolean): MachineMenuItem {
  const settings = { disk: cbmRunFromDiskSetting(machine), cartridge: cbmRunAsCartridgeSetting(machine) };
  return {
    id: `${machine}_run_${way === "disk" ? "from_disk" : "as_cartridge"}`,
    type: "checkbox",
    checked: on,
    enabled: !!mainStore.getState()?.project?.isKliveProject,
    label: t(way === "disk" ? "menu.c64.runFromDisk" : "menu.c64.runAsCartridge"),
    click: async () => {
      mainStore.dispatch(applyProjectSettingAction(settings[way], on ? undefined : true));
      // --- A build runs one way: turning one on turns the other off
      if (!on) mainStore.dispatch(applyProjectSettingAction(settings[way === "disk" ? "cartridge" : "disk"], undefined));
      mainStore.dispatch(incMenuVersionAction());
      await saveKliveProject();
      // --- The log stays English (D9)
      await logEmuEvent(`Run ${way === "disk" ? "from disk" : "as cartridge"} turned ${on ? "off" : "on"}`);
    }
  };
}
