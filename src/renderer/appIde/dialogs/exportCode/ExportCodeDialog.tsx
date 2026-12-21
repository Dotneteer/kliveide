import { useEffect, useMemo, useRef } from "react";

import { useT } from "@common/i18n/useT";
import { PANE_ID_BUILD } from "@common/integration/constants";
import type { EmulatorState } from "@common/state/AppState";
import { incProjectFileVersionAction, setExportDialogInfoAction } from "@common/state/actions";
import { Modal } from "@controls/Modal";
import { useController } from "@mvc/react/useController";
import { useViewModel } from "@mvc/react/useViewModel";
import { useFilePickerPort } from "@mvc/dialogs/useDialogPorts";
import { useAppServices } from "@renderer/appIde/services/AppServicesProvider";
import { useMainApi } from "@renderer/core/MainApi";
import { useDispatch, useRendererContext } from "@renderer/core/RendererProvider";

import { ExportCodeController } from "./ExportCodeController";
import { formatOptionsFor, type ExportCodeEnvironment } from "./ExportCodeModel";
import { isSinclairBasicFile } from "@renderer/appIde/utils/basic-listing-export";
import { readSinclairListing } from "@common/basic/sinclairListing";
import { createSettingsReader } from "@common/utils/SettingsReader";
import { LANGUAGE_SETTINGS } from "@common/structs/project-const";
import type { ExportCodeDialogResult, ExportCodePorts } from "./ExportCodePorts";
import { ExportCodeView } from "./ExportCodeView";

export type { ExportCodeDialogResult } from "./ExportCodePorts";

type Props = {
  onClose: () => void;
  onExport?: (result: ExportCodeDialogResult) => Promise<void> | void;
};

/**
 * Wiring only: services in, ports built from them, and the modal frame around
 * the view.
 */
export const ExportCodeDialog = ({ onClose, onExport }: Props) => {
  const t = useT();
  const dispatch = useDispatch();
  const { store } = useRendererContext();
  const mainApi = useMainApi();
  const files = useFilePickerPort();
  const { outputPaneService, ideCommandsService, validationService } = useAppServices();

  // --- Read once, at open: the dialog owns these settings while it is up, and
  // --- re-seeding from the store mid-edit would fight the user.
  const savedRef = useRef(store.getState()?.project?.exportSettings ?? {});

  // --- The formats follow the machine the code is built for, read once at open as the settings are
  const { machineId, modelId, config } = useRef(store.getState()?.emulatorState ?? ({} as Partial<EmulatorState>)).current;
  // --- ...and the build root's language: a Sinclair BASIC listing exports as a program file
  const language = useRef(buildRootLanguage(store)).current;
  const env = useMemo<ExportCodeEnvironment>(
    () => ({ validation: validationService, formats: formatOptionsFor(machineId, language, modelId, config) }),
    [validationService, machineId, language, modelId, config]
  );

  const callbacksRef = useRef({ onClose, onExport });
  callbacksRef.current = { onClose, onExport };

  const ports = useMemo<ExportCodePorts>(
    () => ({
      files,
      close: {
        exported: async (result) => {
          await callbacksRef.current.onExport?.(result);
          callbacksRef.current.onClose();
        },
        cancelled: () => callbacksRef.current.onClose()
      },
      service: {
        persistSettings: async (settings) => {
          dispatch(setExportDialogInfoAction(settings));
          await mainApi.saveProject();
          dispatch(incProjectFileVersionAction());
        },
        runExport: async (command) => {
          const buildPane = outputPaneService.getOutputPaneBuffer(PANE_ID_BUILD);
          return await ideCommandsService.executeCommand(command, buildPane);
        },
        notify: (type, title, message) => mainApi.displayMessageBox(type, title, message),
        declaredProgramName: async () => {
          if (language !== "sinclairbas") return undefined;
          const state = store.getState();
          const root = state?.project?.buildRoots?.[0];
          if (!root || !state?.project?.folderPath) return undefined;
          try {
            return readSinclairListing(await mainApi.readTextFile(`${state.project.folderPath}/${root}`)).header.name;
          } catch {
            return undefined;
          }
        }
      }
    }),
    [dispatch, files, ideCommandsService, language, mainApi, outputPaneService, store]
  );

  const controller = useController(
    () => new ExportCodeController(ports, env, savedRef.current)
  );
  const vm = useViewModel(controller);

  useEffect(() => {
    void controller.dispatch({ type: "opened" });
  }, [controller]);

  useEffect(() => {
    void controller.dispatch({ type: "environmentChanged", env });
  }, [controller, env]);

  return (
    <Modal
      title={t("dialog.exportCode.title")}
      iconName="repo-push"
      isOpen={true}
      fullScreen={false}
      width={500}
      translateY={0}
      footerVisible={false}
      onClose={() => {
        void controller.dispatch({ type: "cancelRequested" });
      }}
    >
      <ExportCodeView vm={vm} dispatch={(intent) => void controller.dispatch(intent)} />
    </Modal>
  );
};

/** `sinclairbas` when the project's build root is a Sinclair BASIC listing: its exports differ */
function buildRootLanguage(store: { getState(): any }): string | undefined {
  const state = store.getState();
  const root = state?.project?.buildRoots?.[0];
  if (!root) return undefined;
  return isSinclairBasicFile(root, createSettingsReader(state).readSetting(LANGUAGE_SETTINGS)) ? "sinclairbas" : undefined;
}
