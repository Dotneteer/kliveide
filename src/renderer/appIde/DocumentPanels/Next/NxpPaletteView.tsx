import type { NxpVariant } from "@common/zxnext/nxpFile";
import { useT } from "@common/i18n/useT";
import { NextPaletteViewer } from "@renderer/controls/NextPaletteViewer";
import { Check } from "@renderer/features/memoryMap/FrameControls";
import styles from "./NxpPaletteView.module.scss";

type BarProps = {
  variant: NxpVariant;
  editing?: boolean;
  /** Turns editing on or off; only the 512-byte variant can be edited */
  onEditingChange?: (editing: boolean) => void;
};

const TITLE_KEYS = {
  full: "panels.next.palette.fullTitle",
  rgb332: "panels.next.palette.rgb332Title",
  fourBit: "panels.next.palette.fourBitTitle"
} as const;

/**
 * The one-line bar above an `.nxp` file: what the file is, and either the option to edit it, which says
 * that the changes go to the file, or why it cannot be edited
 * (`dev/ai/ui-theming-intent-and-lessons.md`, "A Read-Only View Of An Editor").
 */
export const NxpPaletteBar = ({ variant, editing = false, onEditingChange }: BarProps) => {
  const t = useT();
  const detail =
    variant === "full"
      ? undefined
      : t(variant === "rgb332" ? "panels.next.palette.rgb332Detail" : "panels.next.palette.fourBitDetail");
  return (
    <div className={styles.bar} role="toolbar" aria-label={t("panels.next.palette.nxpBar")}>
      {!editing && <span className={styles.readOnlyBadge}>{t("panels.next.palette.readOnly")}</span>}
      <span className={styles.title}>{t(TITLE_KEYS[variant])}</span>
      {detail && (
        <span className={styles.detail} title={detail}>
          {detail}
        </span>
      )}
      {variant === "full" && (
        <Check
          label={t("panels.next.palette.allowEditing")}
          value={editing}
          onChange={(value) => onEditingChange?.(value)}
        />
      )}
    </div>
  );
};

type ViewProps = {
  palette: number[];
  variant: NxpVariant;
  onEditingChange?: (editing: boolean) => void;
};

/** An `.nxp` file shown read-only: the palette editor's grid without its tools, so nothing can save it. */
export const NxpPaletteView = ({ palette, variant, onEditingChange }: ViewProps) => (
  <>
    <NxpPaletteBar variant={variant} onEditingChange={onEditingChange} />
    <div className={styles.palette}>
      <NextPaletteViewer
        palette={palette}
        /* --- The palette editor's swatch size */
        cellSize={29}
        rowCount={palette.length / 16}
        usePriority={variant !== "rgb332"}
      />
    </div>
  </>
);
