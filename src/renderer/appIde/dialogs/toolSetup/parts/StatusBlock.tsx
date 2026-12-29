import classnames from "classnames";

import { useT } from "@common/i18n/useT";
import { Icon } from "@renderer/controls/Icon";

import type { StatusViewModel } from "../ToolSetupViewModel";
import styles from "../ToolSetupDialog.module.scss";
import { PathText } from "./PathText";
import { richText } from "./richText";

const BADGE_ICON = {
  passed: { iconName: "check", fill: "--status-success", testId: "tool-setup-integrated-badge" },
  failed: { iconName: "warning", fill: "--status-error", testId: "tool-setup-broken-badge" }
} as const;

const DETAIL_TEST_ID = {
  note: "tool-setup-status-note",
  error: "tool-setup-status-error",
  version: "tool-setup-version"
} as const;

// --- What Klive uses right now, as a readable sentence.
export const StatusBlock = ({ status }: { status: StatusViewModel }) => {
  const t = useT();
  return (
  <div className={classnames(styles.row, styles.block)}>
    <span className={styles.label}>{t("dialog.toolSetup.row.inUse")}</span>
    <div className={styles.blockValue}>
      {status.kind === "none" ? (
        <>
          <div className={styles.blockLine}>
            <span data-testid="tool-setup-status">{status.text}</span>
          </div>
          <div className={styles.blockHint}>{status.hint}</div>
        </>
      ) : (
        <>
          {/* --- The highlight is earned by the check, not by the presence of a
              --- setting, so both the badge and the color follow one verdict. */}
          <div
            className={classnames(styles.blockLine, {
              [styles.integrated]: status.badge === "passed",
              [styles.failed]: status.badge === "failed"
            })}
          >
            {status.badge !== "none" && (
              <span
                className={styles.badge}
                role="img"
                aria-label={status.badgeLabel}
                title={status.badgeTitle}
                data-testid={BADGE_ICON[status.badge].testId}
              >
                <Icon
                  iconName={BADGE_ICON[status.badge].iconName}
                  width={16}
                  height={16}
                  fill={BADGE_ICON[status.badge].fill}
                />
              </span>
            )}
            <PathText
              testId="tool-setup-executable-path"
              value={status.executablePath}
              fallback={t("dialog.toolSetup.status.notResolved")}
            />
          </div>
          <div
            className={classnames(styles.blockHint, styles.twoLines, {
              [styles.integrated]: status.badge === "passed",
              [styles.failed]: status.badge === "failed"
            })}
            title={status.detailTitle}
          >
            {richText(t, "dialog.toolSetup.status.headlineInScope", {
              headline: <span data-testid="tool-setup-status">{status.headline}</span>,
              scope: <span data-testid="tool-setup-scope">{status.scopeLabel}</span>
            })}
            <span className={styles.sep}>&middot;</span>
            <span
              className={status.detail.kind === "version" ? undefined : styles.messageText}
              data-testid={DETAIL_TEST_ID[status.detail.kind]}
            >
              {status.detail.text}
            </span>
          </div>
        </>
      )}
    </div>
  </div>
  );
};
