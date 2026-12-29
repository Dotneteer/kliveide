import { ReactElement } from "react";
import { DialogControls } from "@renderer/controls/overlay/DialogProvider";
import {
  ABOUT_DIALOG,
  EXPORT_CODE_DIALOG,
  EXCLUDED_PROJECT_ITEMS_DIALOG,
  FIRST_STARTUP_DIALOG_IDE,
  NEW_PROJECT_DIALOG,
  SJASMPLUS_INTEGRATION_DIALOG,
  LZ80N_INTEGRATION_DIALOG,
  MACHINE_SELECT_DIALOG,
  SETTINGS_DIALOG,
  DETECT_CODE_DATA_DIALOG,
  BORIEL_SETUP_DIALOG,
  Z88DK_INTEGRATION_DIALOG,
  MAKE_PROJECT_DIALOG
} from "@messaging/dialog-ids";
import type { AboutDialogData } from "@common/messaging/about-dialog";
import { AboutDialog, AboutDialogResult } from "./AboutDialog";
import {
  NewProjectDialog,
  NewProjectDialogResult
} from "./newProject/NewProjectDialog";
import {
  ExportCodeDialog,
  ExportCodeDialogResult
} from "./exportCode/ExportCodeDialog";
import {
  ExcludedProjectItemsDialog,
  ExcludedProjectItemsDialogResult
} from "./excludedItems/ExcludedProjectItemsDialog";
import {
  FirstStartDialog,
  FirstStartDialogResult
} from "./FirstStartDialog";
import {
  MachineSelectDialog,
  MachineSelectDialogResult
} from "./machineSelect/MachineSelectDialog";
import {
  ToolSetupDialog,
  ToolSetupDialogResult
} from "./toolSetup/ToolSetupDialog";

import { BorielSetupDialog, type BorielSetupDialogResult } from "./boriel/BorielSetupDialog";
import { Z88dkIntegrationDialog, type Z88dkIntegrationDialogResult } from "./z88dk/Z88dkIntegrationDialog";
import { SettingsDialog, type SettingsDialogResult } from "./settings/SettingsDialog";
import { DetectDialog, type DetectDialogResult } from "./detect/DetectDialog";
import {
  MakeProjectDialog,
  type MakeProjectDialogData,
  type MakeProjectDialogResult
} from "./makeProject/MakeProjectDialog";

export type IdeDialogResult =
  | NewProjectDialogResult
  | ExportCodeDialogResult
  | ExcludedProjectItemsDialogResult
  | FirstStartDialogResult
  | AboutDialogResult
  | ToolSetupDialogResult
  | MachineSelectDialogResult
  | SettingsDialogResult
  | DetectDialogResult
  | BorielSetupDialogResult
  | Z88dkIntegrationDialogResult
  | MakeProjectDialogResult;

export type IdeDialogRenderer = (
  data: any,
  controls: DialogControls<IdeDialogResult>
) => ReactElement;

export const ideDialogRegistry: Record<number, IdeDialogRenderer> = {
  [NEW_PROJECT_DIALOG]: (_, controls) => (
    <NewProjectDialog onCreate={(result) => controls.close(result)} onClose={controls.cancel} />
  ),
  [EXPORT_CODE_DIALOG]: (_, controls) => (
    <ExportCodeDialog onExport={(result) => controls.close(result)} onClose={controls.cancel} />
  ),
  [EXCLUDED_PROJECT_ITEMS_DIALOG]: (_, controls) => (
    <ExcludedProjectItemsDialog onApply={(result) => controls.close(result)} onClose={controls.cancel} />
  ),
  [FIRST_STARTUP_DIALOG_IDE]: (_, controls) => (
    <FirstStartDialog onResolve={(result) => controls.close(result)} onClose={controls.cancel} />
  ),
  [ABOUT_DIALOG]: (data, controls) => (
    <AboutDialog
      about={data as AboutDialogData}
      onClose={(result) => controls.close(result)}
    />
  ),
  [SJASMPLUS_INTEGRATION_DIALOG]: (_, controls) => (
    <ToolSetupDialog tool="sjasmplus" onClose={(result) => controls.close(result)} />
  ),
  [LZ80N_INTEGRATION_DIALOG]: (_, controls) => (
    <ToolSetupDialog tool="lz80n" onClose={(result) => controls.close(result)} />
  ),
  [Z88DK_INTEGRATION_DIALOG]: (_, controls) => (
    <Z88dkIntegrationDialog onClose={(result) => controls.close(result)} />
  ),
  [MACHINE_SELECT_DIALOG]: (data, controls) => (
    <MachineSelectDialog data={data} onResult={(result) => controls.close(result)} onClose={controls.cancel} />
  ),
  [SETTINGS_DIALOG]: (data, controls) => <SettingsDialog data={data} onClose={controls.cancel} />,
  [BORIEL_SETUP_DIALOG]: (data, controls) => (
    <BorielSetupDialog mode={data?.mode} onClose={(result) => controls.close(result)} />
  ),
  [DETECT_CODE_DATA_DIALOG]: (data, controls) => (
    <DetectDialog skoolPath={data?.skoolPath} onClose={(result) => controls.close(result)} />
  ),
  // --- `data` is `MakeProjectDialogData`; without a folder there is nothing to make a project of
  [MAKE_PROJECT_DIALOG]: (data, controls) =>
    (data as MakeProjectDialogData)?.folder ? (
      <MakeProjectDialog
        data={data as MakeProjectDialogData}
        onDone={(result) => controls.close(result)}
        onClose={controls.cancel}
      />
    ) : (
      <></>
    )
};
