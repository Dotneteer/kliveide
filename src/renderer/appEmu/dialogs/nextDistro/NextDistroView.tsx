import { useT } from "@common/i18n/useT";
import { Button } from "@renderer/controls/Button";

import type { NextDistroIntent } from "./NextDistroIntents";
import type { NextDistroViewModel } from "./NextDistroViewModel";
import styles from "./NextDistroDialog.module.scss";

export type NextDistroViewProps = {
  vm: NextDistroViewModel;
  dispatch: (intent: NextDistroIntent) => void;
};

/** The dialog body: renders the view model and reports what the user did */
export const NextDistroView = ({ vm, dispatch }: NextDistroViewProps) => {
  const t = useT();
  return (
    <div className={styles.body}>
      <div className={styles.text} data-testid="next-distro-intro">
        {vm.intro}
      </div>
      <div className={`${styles.text} ${styles.muted}`}>
        {t("dialog.nextDistro.license")}{" "}
        <button type="button" className={styles.link} onClick={() => dispatch({ type: "licenseRequested" })}>
          {t("dialog.nextDistro.showLicense")}
        </button>
      </div>
      {vm.damaged && (
        <div className={`${styles.text} ${styles.warning}`} data-testid="next-distro-damaged">
          {vm.damaged}
        </div>
      )}

      {vm.error && (
        <div className={styles.error} role="alert" data-testid="next-distro-error">
          <span>{vm.error.text}</span>
          {vm.error.detail && <span className={styles.detail}>{vm.error.detail}</span>}
          {vm.error.copyLink && (
            <button type="button" className={styles.link} onClick={() => dispatch({ type: "copyUrlRequested" })}>
              {vm.error.copyLink}
            </button>
          )}
        </div>
      )}

      {/* One slot of one height: the folder until the work starts, then its progress */}
      <div className={styles.slot}>
        {vm.folder && (
          <div className={styles.row}>
            <span className={`${styles.muted} ${styles.label}`}>{t("dialog.nextDistro.folderLabel")}</span>
            <span className={styles.path} title={vm.folder.path} data-testid="next-distro-folder">
              <bdi dir="ltr">{vm.folder.path}</bdi>
            </span>
            {vm.folder.canUseDefault && (
              <Button
                text={t("dialog.nextDistro.useDefault")}
                variant="secondary"
                clicked={() => dispatch({ type: "defaultFolderRequested" })}
              />
            )}
            <Button
              text={t("dialog.nextDistro.browse")}
              variant="secondary"
              clicked={() => dispatch({ type: "browseRequested" })}
            />
          </div>
        )}
        {vm.progress && (
          <div className={styles.progress} data-testid="next-distro-progress">
            <div
              className={styles.progressTrack}
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={vm.progress.percent}
            >
              <i className={styles.progressFill} style={{ width: `${vm.progress.percent}%` }} />
            </div>
            <span className={styles.muted} role="status">
              {vm.progress.text}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
