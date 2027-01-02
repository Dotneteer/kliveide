import { useMemo, useRef } from "react";

import { useT } from "@common/i18n/useT";
import type { NextDistroDialogData, NextDistroDialogResult } from "@common/zxnext/nextDistribution";
import { Modal } from "@controls/Modal";
import { useMainApi } from "@renderer/core/MainApi";
import { useController } from "@mvc/react/useController";
import { useViewModel } from "@mvc/react/useViewModel";

import { NextDistroController } from "./NextDistroController";
import type { NextDistroPorts } from "./NextDistroPorts";
import { NextDistroView } from "./NextDistroView";

type Props = {
  data: NextDistroDialogData;
  onClose: (result: NextDistroDialogResult) => void;
};

/**
 * Wiring only: ports built from the renderer services, and the modal frame around the view. Every
 * decision lives in the controller and the model (`dev/ai/ui-mvc-guide.md`).
 */
export const NextDistroDialog = ({ data, onClose }: Props) => {
  const t = useT();
  const mainApi = useMainApi();

  // --- The controller keeps its ports for its lifetime; read the callback through a ref
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const ports = useMemo<NextDistroPorts>(
    () => ({
      service: {
        start: (modelId, folder, file) => mainApi.startNextDistro(modelId, folder, file),
        status: (setId) => mainApi.getNextDistroStatus(setId),
        cancel: (setId) => mainApi.cancelNextDistro(setId),
        pickFolder: (current) => mainApi.pickNextDistroFolder(current),
        pickCopy: () => mainApi.pickNextDistroCopy(),
        showLicense: () => mainApi.showNextLicense()
      },
      clipboard: { writeText: (text) => navigator.clipboard.writeText(text) },
      clock: { now: () => Date.now(), wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)) },
      close: { close: (result) => onCloseRef.current(result) }
    }),
    [mainApi]
  );

  const controller = useController(() => new NextDistroController(ports, data));
  const vm = useViewModel(controller);

  return (
    <Modal
      title={vm.title}
      iconName="download"
      isOpen={true}
      fullScreen={false}
      width={560}
      primaryLabel={vm.primary.label}
      primaryEnabled={vm.primary.enabled}
      secondaryLabel={vm.secondary.label}
      secondaryVisible={vm.secondary.visible}
      cancelLabel={t("common.button.cancel")}
      initialFocus="primary"
      closeOnOutsideClick={false}
      onClose={() => {
        void controller.dispatch({ type: "closeRequested" });
      }}
      onCancelClicked={async () => {
        // --- Returning true keeps the modal open; the controller decides when it closes
        void controller.dispatch({ type: "closeRequested" });
        return true;
      }}
      onPrimaryClicked={async () => {
        void controller.dispatch({ type: "downloadRequested" });
        return true;
      }}
      onSecondaryClicked={async () => {
        void controller.dispatch({ type: "copyRequested" });
        return true;
      }}
    >
      <NextDistroView vm={vm} dispatch={(intent) => void controller.dispatch(intent)} />
    </Modal>
  );
};
