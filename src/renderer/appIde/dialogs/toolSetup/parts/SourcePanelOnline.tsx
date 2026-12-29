import classnames from "classnames";

import { useT } from "@common/i18n/useT";
import { Button } from "@renderer/controls/Button";
import Dropdown from "@renderer/controls/Dropdown";
import { Checkbox } from "@renderer/controls/Checkbox";

import type { ToolSetupIntent } from "../ToolSetupIntents";
import type { OnlineViewModel } from "../ToolSetupViewModel";
import styles from "../ToolSetupDialog.module.scss";
import { PathText } from "./PathText";
import { Row } from "./Row";
import { richText } from "./richText";

type Props = {
  tool: string;
  online: OnlineViewModel;
  disabled: boolean;
  dispatch: (intent: ToolSetupIntent) => void;
};

export const SourcePanelOnline = ({ tool, online, disabled, dispatch }: Props) => {
  const t = useT();
  return online.kind === "unavailable" ? (
    // --- The tool publishes Windows binaries and source archives only, so there
    // --- is nothing to download here. Explain and point at the repository.
    <>
      <Row label={t("dialog.toolSetup.row.downloads")}>
        <span>{t("dialog.toolSetup.online.windowsOnly")}</span>
      </Row>
      <div className={styles.steps}>
        <div>{t("dialog.toolSetup.online.stepBuild", { tool })}</div>
        <div>
          {richText(t, "dialog.toolSetup.online.stepSelect", {
            localExecutable: <em>{t("dialog.toolSetup.source.local")}</em>
          })}
        </div>
      </div>
      <Row label={t("dialog.toolSetup.row.project")}>
        <a
          className={styles.link}
          href={online.repositoryUrl}
          target="_blank"
          rel="noreferrer"
        >
          {online.repositoryLabel}
        </a>
      </Row>
      <div className={styles.spacer} />
    </>
  ) : (
    <>
      <Row label={t("dialog.toolSetup.row.release")}>
        {/*
          * The app's `Dropdown`, not a native `<select>`.
          *
          * This dialog is the MVC pattern's reference implementation and was the last place still
          * using bare form controls, so a native select sat beside the app's own dropdowns looking
          * like neither. The swap waited on `Dropdown` gaining an `enabled` prop — these two
          * selects need to disable while a refresh is in flight, and the shared control had no way
          * to say so.
          */}
        <Dropdown
          testId="tool-setup-release-select"
          ariaLabel={t("dialog.toolSetup.online.releaseAriaLabel", { tool })}
          options={
            online.releases.length === 0
              ? [{ value: "", label: t("dialog.toolSetup.online.noReleases") }]
              : online.releases
          }
          initialValue={online.selectedTag}
          enabled={!online.releaseSelectDisabled}
          onChanged={(tagName) => dispatch({ type: "releaseSelected", tagName })}
        />
        <Button
          text={t("dialog.toolSetup.button.refresh")}
          variant="secondary"
          disabled={online.refreshDisabled}
          clicked={() => dispatch({ type: "refreshReleasesRequested" })}
        />
      </Row>
      {/* --- What GitHub answered about the list above, with the switch that widens it */}
      <Row label="GitHub">
        <span
          className={classnames(styles.messageText, { [styles.failed]: online.statusFailed })}
          data-testid="tool-setup-release-status"
          title={online.statusText}
        >
          {online.statusText}
        </span>
        <span className={styles.checkboxRight}>
          {/* --- The shared `Checkbox`, which associates its label with its input; the hand-rolled
              --- pair here did not, so it had no accessible name. */}
          <Checkbox
            label={t("dialog.toolSetup.online.showPrereleases")}
            initialValue={online.includePrereleases}
            enabled={!online.prereleasesDisabled}
            onChange={(value) => dispatch({ type: "prereleasesToggled", value })}
          />
        </span>
      </Row>
      <Row label={t("dialog.toolSetup.row.asset")}>
        <Dropdown
          testId="tool-setup-asset-select"
          ariaLabel={t("dialog.toolSetup.online.assetAriaLabel", { tool })}
          options={
            online.assets.length === 0 ? [{ value: "", label: t("dialog.toolSetup.online.noAssets") }] : online.assets
          }
          initialValue={online.selectedAssetName}
          enabled={!online.assetSelectDisabled}
          onChanged={(name) => dispatch({ type: "assetSelected", name })}
        />
      </Row>
      <Row label={t("dialog.toolSetup.row.folder")}>
        <Button
          text={t("dialog.toolSetup.button.selectFolder")}
          variant="secondary"
          disabled={disabled}
          clicked={() => dispatch({ type: "selectDownloadFolderRequested" })}
        />
        <PathText
          testId="tool-setup-download-folder"
          value={online.downloadFolder}
          fallback={t("dialog.toolSetup.online.folderNotSelected")}
          muted
        />
        <span className={styles.pushRight}>
          <Button
            text={t("dialog.toolSetup.button.download")}
          variant="secondary"
            disabled={!online.downloadEnabled}
            clicked={() => dispatch({ type: "downloadRequested" })}
          />
        </span>
      </Row>
      <div className={styles.spacer} />
    </>
  );
};
