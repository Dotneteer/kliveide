import { ReactElement } from "react";
import { DialogControls } from "@renderer/controls/overlay/DialogProvider";
import {
  ABOUT_DIALOG,
  CREATE_DISK_DIALOG,
  FIRST_STARTUP_DIALOG_EMU,
  Z88_CHANGE_RAM_DIALOG,
  Z88_EXPORT_CARD_DIALOG,
  Z88_INSERT_CARD_DIALOG,
  Z88_REMOVE_CARD_DIALOG,
  JOYSTICK_BINDINGS_DIALOG,
  MACHINE_SELECT_DIALOG,
  SETTINGS_DIALOG,
  BORIEL_SETUP_DIALOG,
  NEXT_DISTRO_DIALOG
} from "@common/messaging/dialog-ids";
import type { AboutDialogData } from "@common/messaging/about-dialog";
import { AboutDialog, AboutDialogResult } from "@renderer/appIde/dialogs/AboutDialog";
import {
  FirstStartDialog,
  FirstStartDialogResult
} from "@renderer/appIde/dialogs/FirstStartDialog";
import {
  CreateDiskDialog,
  CreateDiskDialogResult
} from "./createDisk/CreateDiskDialog";
import {
  Z88RemoveCardDialog,
  Z88RemoveCardDialogResult
} from "./z88/removeCard/Z88RemoveCardDialog";
import {
  Z88InsertCardDialog,
  Z88InsertCardDialogResult
} from "./z88/insertCard/Z88InsertCardDialog";
import {
  Z88ExportCardDialog,
  Z88ExportCardDialogResult
} from "./Z88ExportCardDialog";
import {
  Z88ChangeRamDialog,
  Z88ChangeRamDialogResult
} from "./z88/changeRam/Z88ChangeRamDialog";
import {
  MachineSelectDialog,
  MachineSelectDialogResult
} from "@renderer/appIde/dialogs/machineSelect/MachineSelectDialog";
import {
  JoystickBindingsDialog,
  JoystickBindingsDialogResult
} from "./joystick/JoystickBindingsDialog";

import { SettingsDialog, type SettingsDialogResult } from "@renderer/appIde/dialogs/settings/SettingsDialog";
import {
  BorielSetupDialog,
  type BorielSetupDialogResult
} from "@renderer/appIde/dialogs/boriel/BorielSetupDialog";

import type { NextDistroDialogResult } from "@common/zxnext/nextDistribution";
import { NextDistroDialog } from "./nextDistro/NextDistroDialog";

export type EmuDialogResult =
  | JoystickBindingsDialogResult
  | FirstStartDialogResult
  | CreateDiskDialogResult
  | Z88RemoveCardDialogResult
  | Z88InsertCardDialogResult
  | Z88ExportCardDialogResult
  | Z88ChangeRamDialogResult
  | AboutDialogResult
  | MachineSelectDialogResult
  | SettingsDialogResult
  | BorielSetupDialogResult
  | NextDistroDialogResult;

export type EmuDialogRenderer = (
  data: any,
  controls: DialogControls<EmuDialogResult>
) => ReactElement;

export const emuDialogRegistry: Record<number, EmuDialogRenderer> = {
  [JOYSTICK_BINDINGS_DIALOG]: (_, controls) => (
    <JoystickBindingsDialog
      onSave={(result) => controls.close(result)}
      onClose={controls.cancel}
    />
  ),
  [FIRST_STARTUP_DIALOG_EMU]: (_, controls) => (
    <FirstStartDialog onResolve={(result) => controls.close(result)} onClose={controls.cancel} />
  ),
  [Z88_REMOVE_CARD_DIALOG]: (data, controls) => (
    <Z88RemoveCardDialog
      slot={data}
      onRemove={(result) => controls.close(result)}
      onClose={controls.cancel}
    />
  ),
  [Z88_INSERT_CARD_DIALOG]: (data, controls) => (
    <Z88InsertCardDialog
      slot={data}
      onInsert={(result) => controls.close(result)}
      onClose={controls.cancel}
    />
  ),
  [Z88_EXPORT_CARD_DIALOG]: (data, controls) => (
    <Z88ExportCardDialog
      slot={data}
      onExport={(result) => controls.close(result)}
      onClose={controls.cancel}
    />
  ),
  [Z88_CHANGE_RAM_DIALOG]: (_, controls) => (
    <Z88ChangeRamDialog onChange={(result) => controls.close(result)} onClose={controls.cancel} />
  ),
  [CREATE_DISK_DIALOG]: (_, controls) => (
    <CreateDiskDialog onCreate={(result) => controls.close(result)} onClose={controls.cancel} />
  ),
  [ABOUT_DIALOG]: (data, controls) => (
    <AboutDialog
      about={data as AboutDialogData}
      onClose={(result) => controls.close(result)}
    />
  ),
  [MACHINE_SELECT_DIALOG]: (data, controls) => (
    <MachineSelectDialog data={data} onResult={(result) => controls.close(result)} onClose={controls.cancel} />
  ),
  [SETTINGS_DIALOG]: (data, controls) => <SettingsDialog data={data} onClose={controls.cancel} />,
  [BORIEL_SETUP_DIALOG]: (data, controls) => (
    <BorielSetupDialog mode={data?.mode} onClose={(result) => controls.close(result)} />
  ),
  [NEXT_DISTRO_DIALOG]: (data, controls) => (
    <NextDistroDialog data={data} onClose={(result) => controls.close(result)} />
  )
};
