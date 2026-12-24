import { useT } from "@common/i18n/useT";
import { TextInput } from "@controls/TextInput";
import { Checkbox } from "@renderer/controls/Checkbox";
import { DialogForm } from "@renderer/controls/DialogForm";
import { DialogRow } from "@renderer/controls/DialogRow";
import Dropdown from "@renderer/controls/Dropdown";

import type { ExportCodeIntent } from "./ExportCodeIntents";
import type { ExportCodeSettings } from "./ExportCodeModel";
import type { ExportCodeViewModel } from "./ExportCodeViewModel";
import styles from "./ExportCodeDialog.module.scss";

export type ExportCodeViewProps = {
  vm: ExportCodeViewModel;
  dispatch: (intent: ExportCodeIntent) => void;
};

/**
 * The Export Code dialog body. Which sections appear is a view-model field, not
 * a conditional about the format: the rule that HEX has no loader lives in the
 * model, where it can be tested without rendering anything.
 */
export const ExportCodeView = ({ vm, dispatch }: ExportCodeViewProps) => {
  const t = useT();
  // --- Every form control reports the same way; only the field differs.
  const edit = (patch: Partial<ExportCodeSettings>) =>
    dispatch({ type: "settingEdited", patch });

  return (
    <DialogForm
      submitLabel={vm.submitLabel}
      submitDisabled={!vm.submitEnabled}
      submitting={vm.submitting}
      onSubmit={() => dispatch({ type: "exportRequested" })}
      onCancel={() => dispatch({ type: "cancelRequested" })}
    >
      <DialogRow label={t("dialog.exportCode.field.format")}>
        <div className={styles.dropdownWrapper} data-testid="export-format">
          <Dropdown
            placeholder={t("dialog.exportCode.selectPlaceholder")}
            options={vm.format.options}
            initialValue={vm.format.value}
            width={140}
            onChanged={(formatId) => edit({ formatId })}
          />
        </div>
      </DialogRow>
      <DialogRow label={t("dialog.exportCode.field.folder")}>
        <TextInput
          value={vm.exportFolder.value}
          error={vm.exportFolder.error}
          buttonIcon="folder"
          buttonTitle={t("dialog.exportCode.field.folderBrowse")}
          // --- The controller owns the picker, so browse reports the click and
          // --- resolves empty; the chosen folder arrives back through the view
          // --- model rather than through TextInput's own onChange.
          browse={async () => {
            dispatch({ type: "selectExportFolderRequested" });
            return undefined;
          }}
          onChange={(exportFolder) => edit({ exportFolder })}
        />
      </DialogRow>
      <DialogRow label={t("dialog.exportCode.field.fileName")}>
        <TextInput
          value={vm.exportName.value}
          error={vm.exportName.error}
          autoFocus={true}
          onChange={(exportName) => edit({ exportName })}
        />
      </DialogRow>
      <DialogRow label={t("dialog.exportCode.field.programName")}>
        <TextInput
          value={vm.programName.value}
          width={100}
          maxLength={10}
          onChange={(programName) => edit({ programName })}
        />
      </DialogRow>

      {vm.romBank.kind === "shown" && (
        <DialogRow label={t("dialog.exportCode.field.romBank")}>
          <div className={styles.dropdownWrapper} data-testid="export-rom-bank">
            <Dropdown
              placeholder={t("dialog.exportCode.selectPlaceholder")}
              options={vm.romBank.options}
              initialValue={vm.romBank.value}
              width={92}
              onChanged={(romBank) => edit({ romBank })}
            />
          </div>
        </DialogRow>
      )}

      {vm.loader.kind === "shown" && (
        <DialogRow rows={true}>
          <Checkbox
            initialValue={vm.loader.checked}
            right={true}
            label={vm.loader.label}
            onChange={(startBlock) => edit({ startBlock })}
          />
        </DialogRow>
      )}

      {vm.startup.kind === "shown" && (
        <>
          <DialogRow label={t("dialog.exportCode.field.startupOptions")} />
          <DialogRow rows={true}>
            <Checkbox
              initialValue={vm.startup.addClear}
              right={true}
              label={t("dialog.exportCode.option.addClear")}
              onChange={(addClear) => edit({ addClear })}
            />
            <Checkbox
              initialValue={vm.startup.addPause}
              right={true}
              label={t("dialog.exportCode.option.addPause")}
              onChange={(addPause) => edit({ addPause })}
            />
            <Checkbox
              initialValue={vm.startup.singleBlock}
              right={true}
              label={t("dialog.exportCode.option.singleBlock")}
              onChange={(singleBlock) => edit({ singleBlock })}
            />
          </DialogRow>
          <DialogRow label={t("dialog.exportCode.field.border")}>
            <div className={styles.dropdownWrapper} data-testid="export-border">
              <Dropdown
                placeholder={t("dialog.exportCode.selectPlaceholder")}
                options={vm.startup.border.options}
                initialValue={vm.startup.border.value}
                width={92}
                onChanged={(borderId) => edit({ borderId })}
              />
            </div>
          </DialogRow>
          <DialogRow label={t("dialog.exportCode.field.screenFile")}>
            <TextInput
              value={vm.startup.screenFile.value}
              error={vm.startup.screenFile.error}
              buttonIcon="file-code"
              buttonTitle={t("dialog.exportCode.field.screenFileBrowse")}
              browse={async () => {
                dispatch({ type: "selectScreenFileRequested" });
                return undefined;
              }}
              onChange={(screenFilename) => edit({ screenFilename })}
            />
          </DialogRow>
          <DialogRow label={t("dialog.exportCode.field.startAddress")}>
            <TextInput
              value={vm.startup.startAddress.value}
              maxLength={5}
              width={60}
              numberOnly
              error={vm.startup.startAddress.error}
              onChange={(startAddress) => edit({ startAddress })}
            />
          </DialogRow>
        </>
      )}
    </DialogForm>
  );
};
