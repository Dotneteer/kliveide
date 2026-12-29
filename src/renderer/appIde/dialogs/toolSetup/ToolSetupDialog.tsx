import { useEffect, useMemo, useRef } from "react";

import { useT } from "@common/i18n/useT";
import { EXTERNAL_TOOLS, type ExternalToolId } from "@common/tools/externalTools";
import { Modal } from "@controls/Modal";
import { useSelector } from "@renderer/core/RendererProvider";
import { useMainApi } from "@renderer/core/MainApi";
import { useController } from "@mvc/react/useController";
import { useViewModel } from "@mvc/react/useViewModel";
import { useConfirmPort, useFilePickerPort } from "@mvc/dialogs/useDialogPorts";

import { ToolSetupController } from "./ToolSetupController";
import { readToolSetupEnvironment } from "./ToolSetupModel";
import type { ToolSetupDialogResult, ToolSetupPorts } from "./ToolSetupPorts";
import { ToolSetupView } from "./ToolSetupView";

export type { ToolSetupDialogResult } from "./ToolSetupPorts";

type Props = {
  tool: ExternalToolId;
  onClose: (result: ToolSetupDialogResult) => void;
};

/**
 * Wiring only: Redux state in, ports built from the renderer services, and the
 * modal frame around the view. Every decision lives in the controller and the
 * model, both of which run without React.
 */
export const ToolSetupDialog = ({ tool, onClose }: Props) => {
  const t = useT();
  const mainApi = useMainApi();
  const files = useFilePickerPort();
  const confirm = useConfirmPort();

  // --- Selected as separate primitives so the shallow-equal selector can do its
  // --- job; the environment object itself is memoized from them.
  const { userSettings, projectSettings, isWindows, isKliveProject } = useSelector((state) => ({
    userSettings: state.userSettings,
    projectSettings: state.projectSettings,
    isWindows: state.isWindows ?? false,
    isKliveProject: state.project?.isKliveProject ?? false
  }));
  const env = useMemo(
    () => readToolSetupEnvironment(tool, userSettings, projectSettings, isWindows, isKliveProject),
    [tool, userSettings, projectSettings, isWindows, isKliveProject]
  );

  // --- The controller is built once and holds its ports for its lifetime, so
  // --- the callback is read through a ref: the registry passes a fresh arrow on
  // --- every render, and a captured one would go stale.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const ports = useMemo<ToolSetupPorts>(
    () => ({
      files,
      confirm,
      close: { close: (result) => onCloseRef.current(result) },
      service: {
        probePath: (path) => mainApi.probeToolPath(tool, path),
        getPathSuggestions: () => mainApi.getToolPathSuggestions(tool),
        getDefaultDownloadFolder: () => mainApi.getToolDefaultDownloadFolder(tool),
        listReleases: (request) => mainApi.listToolReleases(tool, request),
        downloadRelease: (request) => mainApi.downloadToolRelease(tool, request),
        validateExecutable: (path) => mainApi.validateToolExecutable(tool, path),
        apply: (request) => mainApi.applyToolIntegration(tool, request)
      }
    }),
    [confirm, files, mainApi, tool]
  );

  // --- The controller is created with the environment it opened on; the effect
  // --- below keeps it current without rebuilding it.
  const controller = useController(() => new ToolSetupController(ports, env));
  const vm = useViewModel(controller);

  useEffect(() => {
    void controller.dispatch({ type: "opened" });
  }, [controller]);

  useEffect(() => {
    void controller.dispatch({ type: "environmentChanged", env });
  }, [controller, env]);

  return (
    <Modal
      title={t("dialog.toolSetup.title", { tool: EXTERNAL_TOOLS[tool].name })}
      iconName="tools"
      isOpen={true}
      fullScreen={false}
      width={640}
      primaryLabel={t("dialog.toolSetup.button.apply")}
      primaryEnabled={vm.buttons.applyEnabled}
      secondaryLabel={t("dialog.toolSetup.button.testAgain")}
      secondaryVisible={true}
      secondaryEnabled={vm.buttons.testEnabled}
      cancelLabel={t("common.button.close")}
      initialFocus="primary"
      closeOnOutsideClick={false}
      onClose={() => {
        void controller.dispatch({ type: "closeRequested" });
      }}
      onCancelClicked={async () => {
        // --- Returning true keeps the modal open; the controller decides.
        void controller.dispatch({ type: "closeRequested" });
        return true;
      }}
      onSecondaryClicked={async () => {
        await controller.dispatch({ type: "testAgainRequested" });
        return true;
      }}
      onPrimaryClicked={async () => {
        await controller.dispatch({ type: "applyRequested" });
        return true;
      }}
    >
      <ToolSetupView vm={vm} dispatch={(intent) => void controller.dispatch(intent)} />
    </Modal>
  );
};
