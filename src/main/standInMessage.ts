import { BrowserWindow, dialog } from "electron";
import { t } from "@common/i18n/i18n";
import { getMachineName } from "@common/machines/machine-registry";

type Machine = { machineId: string; modelId?: string };

/**
 * Tells the user which machine runs in place of a ZX Spectrum Next whose system software they did not
 * download. It is not awaited, so the startup or the project goes on behind the box.
 * @param chosen The Next the settings or the project keep
 * @param running The machine that runs instead
 */
export function showStandInMessage(chosen: Machine, running: Machine): void {
  const model = getMachineName(chosen.machineId, chosen.modelId);
  const machine = getMachineName(running.machineId, running.modelId);
  if (model === machine) return;
  const options = {
    type: "info" as const,
    title: "Klive IDE",
    message: t("messages.standIn.uses", { machine }),
    detail: t("messages.standIn.reason", { model }),
    buttons: [t("common.button.ok")]
  };
  const owner = BrowserWindow.getFocusedWindow();
  (owner ? dialog.showMessageBox(owner, options) : dialog.showMessageBox(options)).catch((err: unknown) =>
    console.error("Could not show the stand-in message", err)
  );
}
