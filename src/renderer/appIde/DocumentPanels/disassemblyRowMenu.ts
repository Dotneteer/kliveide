import type { BreakpointInfo } from "@abstractions/BreakpointInfo";
import { cpuIndexOfPrefix } from "@common/utils/breakpoint-scope";
import type { DisassemblyItem } from "@renderer/appIde/disassemblers/common-types";
import type { NexAnnotationMenuAction } from "@renderer/appIde/DocumentPanels/Next/annotationEditor/NexAnnotationEditorViewModel";

import { breakpointCommandSpec } from "@common/utils/breakpoint-spec";
import { toHexa4 } from "@renderer/appIde/services/ide-commands";
import { ONE_SHOT_GESTURE } from "@renderer/features/editor/monaco/marginBreakpointMenu";
import { t } from "@common/i18n/i18n";
import type { DefinitionLabel } from "@renderer/appIde/annotations/goToDefinition";

/*
 * The live disassembly view's row menu (`dev/plans/ASSERTIONS_WATCHPOINTS_ONE_SHOT_PLAN.md` §4.2): the
 * gutter's gestures, named and discoverable. Each item is an IDE command, so the menu adds no
 * second path to the breakpoint set. No React, so the items are tested without a view.
 */

/** The row a right-click landed on. */
export type RowMenuTarget = {
  /** The row's Z80 address. */
  address: number;
  /** What the gutter's commands name the row by: `$8000`, `05:+$0100`, `[main.asm]:12`. */
  spec: string;
  /** The breakpoint the gutter shows on the row, if any. */
  breakpoint?: BreakpointInfo;
  /** The row's listing item: what the annotation entries act on. */
  item?: DisassemblyItem;
};

/**
 * The annotation entries of a live row (`dev/patterns/annotations.md`, "The Live Disassembly View"): the
 * bank document's own, with the same shortcuts, acting on the bank or ROM page the row is in.
 */
export type AnnotationRowMenuItem = {
  id: NexAnnotationMenuAction;
  text: string;
  hint?: string;
  disabled?: boolean;
  /** Why the entry is disabled: the row's memory cannot be annotated, or no set is active. */
  tooltip?: string;
  separatorBefore?: boolean;
  /** For "find-references": the label the entry searches for. */
  label?: DefinitionLabel;
};

/**
 * The annotation entries for a row.
 *
 * @param destination Where the result goes: "your ROM annotations" or the set's file name; absent
 * with `disabledReason` when the row cannot be annotated
 * @param hints The shortcut each action has in a bank document (`NEX_ANNOTATION_SHORTCUTS`)
 * @param regionActions The region kinds this machine offers
 */
export function annotationRowMenuItems(args: {
  destination?: string;
  disabledReason?: string;
  rom: boolean;
  hasOperands: boolean;
  hasDefinition: boolean;
  /**
   * The labels "Go to References" can search for from the row, in order (its own, then its
   * operands'): one entry each. Empty, the entry is shown disabled.
   */
  referenceLabels?: DefinitionLabel[];
  hints: Partial<Record<NexAnnotationMenuAction, string>>;
  regionActions: { id: NexAnnotationMenuAction; text: string }[];
  /**
   * On a ROM row: open the page's working copy in the ROM annotation editor, or — when there is none,
   * and the row's other entries are disabled for that reason — make one.
   */
  romEditor?: "open" | "start";
}): AnnotationRowMenuItem[] {
  const disabled = !!args.disabledReason;
  const rom = args.rom;
  const entry = (
    id: NexAnnotationMenuAction,
    text: string,
    extra: Partial<AnnotationRowMenuItem> = {}
  ): AnnotationRowMenuItem => ({
    id,
    text,
    hint: args.hints[id],
    ...(disabled ? { disabled: true, tooltip: args.disabledReason } : {}),
    ...extra
  });
  return [
    entry("local-label", t(rom ? "panels.doc.rowMenu.labelRom" : "panels.doc.rowMenu.label"), {
      separatorBefore: true
    }),
    entry("synopsis", t(rom ? "panels.doc.rowMenu.synopsisRom" : "panels.doc.rowMenu.synopsis")),
    entry("comment", t(rom ? "panels.doc.rowMenu.commentRom" : "panels.doc.rowMenu.comment")),
    entry(
      "operand-label",
      t(rom ? "panels.doc.rowMenu.operandLabelRom" : "panels.doc.rowMenu.operandLabel"),
      args.hasOperands ? {} : { disabled: true }
    ),
    ...args.regionActions.map((region, index) =>
      entry(region.id, region.text, index === 0 ? { separatorBefore: true } : {})
    ),
    entry("goto-definition", t("panels.doc.rowMenu.gotoDefinition"), {
      separatorBefore: true,
      ...(args.hasDefinition ? {} : { disabled: true })
    }),
    // --- Reading, not editing: offered wherever the row names a label, as Go to Definition is
    ...(args.referenceLabels?.length
      ? args.referenceLabels.map(
          (label, index): AnnotationRowMenuItem => ({
            id: "find-references",
            text: t("panels.next.annotations.menu.findReferencesOf", { name: label.name }),
            hint: index === 0 ? args.hints["find-references"] : undefined,
            label
          })
        )
      : [
          {
            id: "find-references" as const,
            text: t("panels.next.annotations.menu.findReferences"),
            hint: args.hints["find-references"],
            disabled: true
          }
        ]),
    ...(args.romEditor === "open"
      ? [{ id: "open-rom-annotations" as const, text: t("panels.doc.rowMenu.openRomAnnotations"), separatorBefore: true }]
      : args.romEditor === "start"
        ? [{ id: "start-rom-annotations" as const, text: t("panels.doc.rowMenu.startRomAnnotations"), separatorBefore: true }]
        : [])
  ];
}

export type RowMenuItem = {
  id: "toggle" | "addOnce" | "makeOnce" | "keepAfterStop" | "runTo" | "edit" | "showGraphics";
  text: string;
  /** The gesture that does the same. */
  hint?: string;
  disabled?: boolean;
  separatorBefore?: boolean;
  /** The IDE command the item runs; absent for Edit, which opens the dialog. */
  command?: string;
};

const runToModifier =
  typeof navigator !== "undefined" && /mac/i.test(navigator.platform ?? "") ? "Cmd" : "Ctrl";

/** The items for a row, in menu order. */
export function disassemblyRowMenuItems(
  target: RowMenuTarget,
  partitionLabels: Record<number, string>
): RowMenuItem[] {
  const bp = target.breakpoint;
  // --- An `ASSERTION`/`WPMEM`/`LOGPOINT` comment owns its breakpoint (S3)
  const owned = bp?.owner?.kind === "annotation";
  const spec = bp && !owned ? breakpointCommandSpec(bp, partitionLabels) : undefined;
  const items: RowMenuItem[] = [];
  if (bp && !owned) {
    items.push({ id: "toggle", text: t("panels.doc.rowMenu.removeBreakpoint"), hint: "Right-Click", command: `bp-del ${spec}` });
    if (!bp.logMessage) {
      items.push(
        bp.oneShot
          ? { id: "keepAfterStop", text: t("panels.doc.rowMenu.keepAfterStop"), command: `bp-set ${breakpointCommandSpec({ ...bp, oneShot: false }, partitionLabels)}` }
          : { id: "makeOnce", text: t("panels.doc.rowMenu.removeAfterStop"), hint: ONE_SHOT_GESTURE, command: `bp-set ${breakpointCommandSpec({ ...bp, oneShot: true }, partitionLabels)}` }
      );
    }
  } else {
    items.push(
      { id: "toggle", text: t("panels.doc.rowMenu.addBreakpoint"), hint: "Right-Click", disabled: owned, command: `bp-set ${target.spec}` },
      { id: "addOnce", text: t("panels.doc.rowMenu.addOneShot"), hint: ONE_SHOT_GESTURE, disabled: owned, command: `bp-set ${target.spec} -once` }
    );
  }
  // --- A row of another CPU's listing (`drive8:$EBFF`): run-to and the graphics finder act on the computer's
  // --- own addresses, so they are not offered
  const otherCpu = cpuIndexOfPrefix(target.spec.split(":")[0]) !== undefined;
  if (!otherCpu) {
    items.push({
      id: "runTo",
      text: t("panels.doc.rowMenu.runToHere"),
      hint: `${runToModifier}+Click`,
      separatorBefore: true,
      command: `run-to $${toHexa4(target.address)}`
    });
  }
  items.push({
    id: "edit",
    text: t("panels.doc.rowMenu.editBreakpoint"),
    hint: "Double-Click",
    disabled: !bp,
    ...(otherCpu ? { separatorBefore: true } : {})
  });
  // --- The graphics finder at the row (`dev/patterns/reverse-engineering-tools.md`, "Graphics finder")
  if (!otherCpu) {
    items.push({
      id: "showGraphics",
      text: t("panels.doc.rowMenu.showAsGraphics"),
      separatorBefore: true,
      command: `gfx $${toHexa4(target.address)}`
    });
  }
  return items;
}
