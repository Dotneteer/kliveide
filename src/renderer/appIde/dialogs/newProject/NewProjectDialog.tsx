import { useEffect, useMemo, useRef } from "react";

import { useT } from "@common/i18n/useT";
import { Modal } from "@controls/Modal";
import { useController } from "@mvc/react/useController";
import { useViewModel } from "@mvc/react/useViewModel";
import { useFilePickerPort } from "@mvc/dialogs/useDialogPorts";
import { useAppServices } from "@renderer/appIde/services/AppServicesProvider";
import { useMainApi } from "@renderer/core/MainApi";
import { getGlobalSetting, useRendererContext } from "@renderer/core/RendererProvider";
import { normalizeMachineFavorites } from "@common/machines/machine-favorites";
import { machineRegistry } from "@common/machines/machine-registry";
import { SETTING_EMU_MACHINE_FAVORITES } from "@common/settings/setting-const";

import {
  ensureBuildRootsLoaded,
  ensureProjectLoaded,
  ensureWorkspaceLoaded
} from "../../IdeEventsHandler";
import { NewProjectController } from "./NewProjectController";
import type { NewProjectContext, NewProjectEnvironment } from "./NewProjectModel";
import type { NewProjectDialogResult, NewProjectPorts } from "./NewProjectPorts";
import { NewProjectView } from "./NewProjectView";

export type { NewProjectDialogResult } from "./NewProjectPorts";

type Props = {
  onClose: () => void;
  onCreate?: (result: NewProjectDialogResult) => Promise<void> | void;
};

/**
 * Wiring only: services in, ports built from them, and the modal frame around
 * the view. The creation sequence itself lives in the controller.
 */
export const NewProjectDialog = ({ onClose, onCreate }: Props) => {
  const t = useT();
  const mainApi = useMainApi();
  const files = useFilePickerPort();
  const { validationService, projectService, ideCommandsService } = useAppServices();
  const { store } = useRendererContext();

  const env = useMemo<NewProjectEnvironment>(
    () => ({ validation: validationService }),
    [validationService]
  );

  const callbacksRef = useRef({ onClose, onCreate });
  callbacksRef.current = { onClose, onCreate };

  const ports = useMemo<NewProjectPorts>(
    () => ({
      files,
      close: {
        created: async (result) => {
          await callbacksRef.current.onCreate?.(result);
          callbacksRef.current.onClose();
        },
        cancelled: () => callbacksRef.current.onClose()
      },
      service: {
        getTemplateDirectories: (machineId) => mainApi.getTemplateDirectories(machineId),
        getModelsNeedingDownload: () => mainApi.getModelsNeedingDownload(),
        getExistingProjectFolder: (projectName, projectFolder) =>
          mainApi.getExistingProjectFolder(projectName, projectFolder),
        createProject: (request) =>
          mainApi.createKliveProject(
            request.machineId,
            request.projectName,
            request.projectFolder,
            request.modelId,
            request.templateId
          ),
        openFolder: (path) => mainApi.openFolder(path),
        ensureProjectLoaded: async (path) => {
          await ensureProjectLoaded(projectService, path);
        },
        ensureWorkspaceLoaded: async (path) => {
          await ensureWorkspaceLoaded(store, path);
        },
        loadBuildRoots: async () => {
          // --- Waits for the main process to forward them, then reads what
          // --- arrived; the dialog only ever wants the answer.
          await ensureBuildRootsLoaded(store);
          return store.getState().project?.buildRoots ?? [];
        },
        navigateTo: (path) => {
          void ideCommandsService.executeCommand(`nav "${path}"`);
        },
        notify: (type, title, message) => mainApi.displayMessageBox(type, title, message)
      }
    }),
    [files, ideCommandsService, mainApi, projectService, store]
  );

  // --- Read once, at open: the machine the dialog starts on and the default models
  const context = useMemo<NewProjectContext>(() => {
    const emulator = store.getState()?.emulatorState;
    return {
      running: emulator?.machineId
        ? { machineId: emulator.machineId, modelId: emulator.modelId }
        : undefined,
      favorites: normalizeMachineFavorites(
        getGlobalSetting(store, SETTING_EMU_MACHINE_FAVORITES),
        machineRegistry
      )
    };
  }, [store]);

  const controller = useController(() => new NewProjectController(ports, env, { context }));
  const vm = useViewModel(controller);

  useEffect(() => {
    void controller.dispatch({ type: "opened" });
  }, [controller]);

  useEffect(() => {
    void controller.dispatch({ type: "environmentChanged", env });
  }, [controller, env]);

  return (
    <Modal
      title={t("dialog.newProject.title")}
      iconName="file-project"
      isOpen={true}
      fullScreen={false}
      width={500}
      translateY={0}
      footerVisible={false}
      onClose={() => {
        void controller.dispatch({ type: "cancelRequested" });
      }}
    >
      <NewProjectView vm={vm} dispatch={(intent) => void controller.dispatch(intent)} />
    </Modal>
  );
};
