import classnames from "classnames";

import { useT } from "@common/i18n/useT";

import type { ToolSetupViewModel } from "../ToolSetupViewModel";
import styles from "../ToolSetupDialog.module.scss";
import { PathText } from "./PathText";

// --- What Apply would save, with a fixed height so messages never resize the
// --- dialog.
export const ApplyBlock = ({ apply }: { apply: ToolSetupViewModel["apply"] }) => {
  const t = useT();
  return (
  <div className={classnames(styles.row, styles.block)}>
    <span className={styles.label}>{t("dialog.toolSetup.row.toApply")}</span>
    <div className={styles.blockValue}>
      <div className={styles.blockLine}>
        {apply.candidatePath ? (
          <PathText testId="tool-setup-candidate-path" value={apply.candidatePath} fallback="" />
        ) : (
          <span data-testid="tool-setup-candidate-path">
            {t("dialog.toolSetup.apply.nothingSelected")}
          </span>
        )}
      </div>
      <div
        className={classnames(styles.blockHint, styles.twoLines, {
          [styles.integrated]: apply.tone === "passed",
          [styles.failed]: apply.tone === "failed"
        })}
        role="status"
        title={apply.messageTitle}
      >
        <span data-testid="tool-setup-validation">{apply.validationLabel}</span>
        <span className={styles.sep}>&middot;</span>
        <span className={styles.messageText} data-testid="tool-setup-message">
          {apply.message}
        </span>
      </div>
    </div>
  </div>
  );
};
