import classnames from "classnames";
import { AddressLabel, PartitionPrefix } from "@renderer/controls/data";
import { isWidePartitionLabel } from "@renderer/controls/data/partitionWidth";
import { memo } from "react";
import type { KeyboardEvent, MouseEvent } from "react";
import type { BreakpointInfo } from "@abstractions/BreakpointInfo";
import { getBreakpointAddressSpec } from "@common/utils/breakpoints";
import { breakpointCommandSpec } from "@common/utils/breakpoint-spec";
import { LabelSeparator } from "@renderer/controls/layout/LabelSeparator";
import { Label } from "@renderer/controls/layout/Label";
import { Secondary } from "@renderer/controls/layout/Secondary";
import { Value } from "@renderer/controls/layout/Value";
import { Icon } from "@controls/Icon";
import { TooltipFactory, useTooltipRef } from "@controls/Tooltip";
import { t as translate, uiLocale } from "@common/i18n/i18n";
import { useT, type TFunction } from "@common/i18n/useT";
import { BreakpointIndicator } from "./BreakpointIndicator";
import {
  breakpointFilterLines,
  breakpointGlyphOf,
  isConditionalBreakpoint,
  isInactiveBreakpoint
} from "@renderer/appIde/utils/breakpoint-filter-text";
import { formatBranchReadout, isCall, type BranchVerdict } from "./branchVerdict";
import type { DisassemblyItem } from "../disassemblers/common-types";
import { isDataPragma, splitInstructionOperands } from "@renderer/controls/data/DisassemblyText";
import { toDecimal3, toDecimal5, toHexa2, toHexa4 } from "../services/ide-commands";
import styles from "./DisassemblyPanel.module.scss";
import { FLOW_LANES, type FlowPiece } from "./flowGutter";

/**
 * The command that turns `bp` into a one-shot with its filters kept (Shift+click, O1), or
 * `undefined` where none applies: no breakpoint, already a one-shot, a logpoint, or one the
 * comment owns.
 */
export function oneShotCommandOf(
  bp: BreakpointInfo | undefined,
  partitionLabels: Record<number, string>
): string | undefined {
  if (!bp || bp.oneShot || bp.logMessage || bp.owner?.kind === "annotation") return undefined;
  return `bp-set ${breakpointCommandSpec({ ...bp, oneShot: true }, partitionLabels)}`;
}

export type DisassemblyRowViewModel = {
  address: number;
  addressText: string;
  breakpointAddress: number | string;
  breakpointPartition?: string;
  execPoint: boolean;
  /** The exec point is the history cursor's, not the machine's (`dev/plans/LITE_STEP_BACK_PLAN.md` D7) */
  historical: boolean;
  /** The bytes at the historical PC differ from the ones the CPU decoded then (T2) */
  codeChanged: boolean;
  hasBreakpoint: boolean;
  instruction: string;
  labelText: string;
  opCodes: string;
  partitionLabel: string;
  showBankLabel: boolean;
  tstates: string;
  useWidePartitions: boolean;
};

export type DisassemblyRowViewModelParams = {
  bankLabel: boolean;
  /**
   * The bank and offset this row belongs to, when the listing is of a 16K bank rather than of the
   * 64K map.
   *
   * Only used when the row has **no** breakpoint yet, to decide what an unarmed gutter would create.
   * `BreakpointIndicator` builds its `bp-set` from `breakpointAddress`, and the fallback there is
   * the row's Z80 address — which in a bank listing arms a breakpoint at wherever the bank happens
   * to be paged, not at an offset in the bank. The bank gutter then never finds it, because it looks
   * up by offset: the breakpoint exists, shows in the sidebar, and is invisible on the row that made
   * it.
   *
   * See `dev/plans/CSPECT_DIFFERENTIAL_DEBUGGING_PLAN.md` §15.20.
   */
  bankScope?: { bank: number; bankOffset: number };
  /**
   * The `bp-set` prefix of the CPU whose address space the listing shows, when it is not the machine's own
   * (`drive8`, `IDE_INTEGRATION.md` step 7g): the gutter names its addresses `drive8:$EBFF`, so a click arms
   * a breakpoint on that CPU.
   */
  cpuPrefix?: string;
  breakpoint?: BreakpointInfo;
  currentSegment: number;
  decimalView: boolean;
  isFullView: boolean;
  item: DisassemblyItem;
  mem64kLabels: string[];
  partitionLabels: Record<number, string>;
  pausedPc: number;
  showBanks: boolean;
  /**
   * While the history cursor is in the past: the bytes the CPU decoded at `pausedPc` then
   * (`dev/plans/LITE_STEP_BACK_PLAN.md` T2). Undefined at the present.
   */
  historyBytes?: number[];
};

/**
 * Characters the label column reserves when the caller does not size it.
 *
 * Enough for a generated `L1234:` / `L65535:`, which is every label a machine disassembly produces.
 * A listing whose labels are user-named sizes its own column — see `deriveLabelWidthCh`.
 */
export const DEFAULT_LABEL_WIDTH_CH = 10;

/**
 * What a named label's tooltip says: where the name came from, the other names the address has
 * (T9), and, on a ZX80/ZX81 mirror row, which canonical address it repeats. `undefined` for a
 * generated `L1234` or a row without a label.
 */
export function describeLabelOrigin(item: DisassemblyItem): string | undefined {
  if (!item.formattedLabel || !item.labelOrigin) return undefined;
  const lines = [item.labelOrigin];
  for (const alternative of item.labelAlternatives ?? []) {
    lines.push(translate("panels.doc.disassemblyRow.alsoNamed", { name: alternative }));
  }
  if (item.mirrorOf !== undefined) {
    lines.push(translate("panels.doc.disassemblyRow.mirrorOf", { address: `$${toHexa4(item.mirrorOf)}` }));
  }
  return lines.join("\n");
}

/**
 * The text a row puts in its label column.
 *
 * Exported so a panel can size the shared column from the same rule the row renders with, rather
 * than re-deriving it and drifting — the argument `partitionWidth.ts` makes for the bank column.
 */
export function formatDisassemblyLabel(item: DisassemblyItem, decimalView: boolean): string {
  const formattedLabel = item.formattedLabel;
  if (formattedLabel) {
    return formattedLabel.endsWith(":") ? formattedLabel : `${formattedLabel}:`;
  }
  return item.hasLabel
    ? `L${decimalView ? toDecimal5(item.address) : toHexa4(item.address)}:`
    : "";
}

/**
 * Characters the label column occupies, shared by every row in the listing.
 *
 * Only a listing carrying *named* labels needs this. A generated `L1234:` always fits the default,
 * but an annotation label is whatever the user typed, and the cell is `flex: 0 0 auto` with an
 * explicit width — text longer than the cell does not widen it, it spills over the columns to its
 * right. Sized across the whole listing rather than per row, so the columns after it still line up.
 *
 * @param items Every row the listing can show
 * @param decimalView Whether the panel is showing decimal values
 */
export function deriveLabelWidthCh(
  items: readonly DisassemblyItem[],
  decimalView: boolean
): number {
  return items.reduce(
    (widest, item) => Math.max(widest, formatDisassemblyLabel(item, decimalView).length),
    DEFAULT_LABEL_WIDTH_CH
  );
}

/**
 * The instruction column's width when nothing in the listing is longer: fits every Z80 mnemonic
 * with its operands, and every `.defb`/`.defw` row of four values.
 */
export const DEFAULT_INSTRUCTION_WIDTH_CH = 25;

/**
 * The instruction column a listing needs: the default, widened to its longest instruction.
 *
 * A fixed width was enough while every row was a Z80 instruction or a short data directive. An
 * annotated `.NEX` listing also carries `.dma` and `.copper` pragma rows
 * (`.dma wr0 a_to_b, transfer, $4000, $0020` is 38 characters), and a cell narrower than its text
 * wraps it into the row below, overprinting it. Shared by every row, like the comment column, so
 * the comment column still starts at one x.
 */
export function deriveInstructionWidthCh(items: readonly DisassemblyItem[]): number {
  return Math.min(
    MAX_INSTRUCTION_WIDTH_CH,
    items.reduce(
      (widest, item) => Math.max(widest, (item.instruction?.length ?? 0) + 1),
      DEFAULT_INSTRUCTION_WIDTH_CH
    )
  );
}

/**
 * The widest the instruction column grows. Every instruction and pragma row fits (the longest
 * `.dma` row is 38 characters); what does not is data a ROM listing holds as one row, such as a
 * message string. Sized to such a row, the column pushed every comment in the listing off the
 * screen (a SAM ROM page: a 314-character row made it 315 wide). A longer row is cut with an
 * ellipsis and shows its whole text in its tooltip (`instructionClipped`).
 */
export const MAX_INSTRUCTION_WIDTH_CH = 40;

/** Whether a row's instruction is longer than the column, so its cell is cut and given a tooltip. */
export function isInstructionClipped(instruction: string | undefined, instructionWidthCh: number): boolean {
  return (instruction?.length ?? 0) + 1 > instructionWidthCh;
}

/**
 * Whether a row carries anything the *user* put there, as opposed to anything the disassembler
 * worked out. Drives the leading rail: scrolling a bank, the rail is how far the documenting got.
 */
export function isAuthoredRow(item: DisassemblyItem): boolean {
  const annotation = item.annotation;
  if (!annotation) return false;
  return (
    !!annotation.hasLineAnnotation ||
    !!annotation.hasLabel ||
    (!!annotation.regionType && annotation.regionType !== "disassemble")
  );
}

export function deriveDisassemblyRowViewModel({
  bankLabel,
  bankScope,
  cpuPrefix,
  breakpoint,
  currentSegment,
  decimalView,
  isFullView,
  item,
  mem64kLabels,
  partitionLabels,
  pausedPc,
  showBanks,
  historyBytes
}: DisassemblyRowViewModelParams): DisassemblyRowViewModel {
  const address = item.address;
  const execPoint = address === pausedPc;
  // --- Present memory at a historical PC is not necessarily what ran there (self-modifying code, a
  // --- different bank paged in): compare the instruction's bytes with the ones the record holds
  const codeChanged =
    execPoint &&
    !!historyBytes &&
    !!item.opCodes?.length &&
    item.opCodes.slice(0, 4).some((b, i) => historyBytes[i] !== undefined && historyBytes[i] !== b);
  let partitionLabel = isFullView
    ? (mem64kLabels[address >> 13] ?? "")
    : (partitionLabels[currentSegment] ?? "");
  const useWidePartitions = isWidePartitionLabel(partitionLabel, decimalView, showBanks);

  if (useWidePartitions) {
    partitionLabel = toDecimal3(parseInt(partitionLabel, 16));
  }

  const opCodes =
    item.opCodes?.map((opCode) => (decimalView ? toDecimal3(opCode) : toHexa2(opCode))).join(" ") ??
    "";
  return {
    address,
    addressText: decimalView ? toDecimal5(address) : toHexa4(address),
    /*
     * A breakpoint that is not bound to a plain address is named by its *address spec*; an
     * address-bound one shows its raw address.
     *
     * That covers two cases. A source-bound breakpoint reads `[file]:12`, as it always did. And a
     * **bank-relative** one reads `05:+$0100` — which matters beyond display, because
     * `BreakpointIndicator` builds its `bp-set` / `bp-del` / `bp-en` command from this very string.
     * Passing the row's address instead would arm a breakpoint at a Z80 address rather than at an
     * offset in the bank the row belongs to.
     *
     * The address *spec*, not the display key: the key ends in `:W` for a memory-write breakpoint,
     * and the commands take the kind as an option rather than as part of the address, so the key
     * produced `bp-del 05:+$0100:W -w` — which parses as nothing. The address-bound case never hit
     * this only because it passes a number rather than a key.
     */
    breakpointAddress:
      breakpoint?.resource || breakpoint?.bankOffset !== undefined || breakpoint?.cpuIndex
        ? getBreakpointAddressSpec(breakpoint, partitionLabels)
        : cpuPrefix
          ? `${cpuPrefix}:$${toHexa4(address)}`
          : bankScope
          ? // --- No breakpoint here yet, and this is a bank listing: name the site the gutter would
            // --- create as an offset in the bank, not as the address the bank currently sits at.
            getBreakpointAddressSpec(
              { bank: bankScope.bank, bankOffset: bankScope.bankOffset } as BreakpointInfo,
              partitionLabels
            )
          : address,
    breakpointPartition:
      breakpoint?.partition !== undefined ? (partitionLabels[breakpoint.partition] ?? "?") : undefined,
    execPoint,
    historical: execPoint && !!historyBytes,
    codeChanged,
    hasBreakpoint: !!breakpoint,
    instruction: item.instruction ?? "",
    labelText: formatDisassemblyLabel(item, decimalView),
    opCodes,
    partitionLabel,
    showBankLabel: bankLabel && showBanks,
    tstates: item.tstates ? `${item.tstates}${item.tstates2 ? `/${item.tstates2}` : ""}` : "",
    useWidePartitions
  };
}

/**
 * The gutter glyph for a verdict, and the token that paints it.
 *
 * Six states. Five are directions — where control goes — and the sixth says control comes *back*:
 *
 * | State | Glyph | Meaning |
 * |---|---|---|
 * | not taken   | straight vertical   | carries on into the next row |
 * | call / rst  | out-and-back hook   | leaves and returns; `RST n` is `CALL n` in one byte |
 * | back        | arrow up            | jumps to an address at or below this one - a loop closing |
 * | forward     | arrow down          | jumps ahead - a skip |
 * | return      | arrow left          | leaves through the stack |
 * | unknown     | dashed arrow right  | leaves, but the destination cannot be obtained |
 *
 * The two tests are ordered deliberately. **Not-taken is checked first**, because a conditional
 * call that will not be taken carries on to the next instruction like any other fall-through and
 * must not be drawn as a call. **The call test then beats direction**, because a call is a call
 * whichever way its target lies: drawing `rst $08` as "arrow up" put it in the same visual class as
 * a loop closing, which is what it is not.
 *
 * The dashes on `unknown` are the whole idea there: the arrow still says the flow leaves here, and
 * the broken line says we cannot tell you where. A `?` was considered and rejected - it is
 * illegible at this size. See `BranchVerdict.unobtainable`.
 */
export function branchGlyphFor(verdict: BranchVerdict): { iconName: string; fill: string } {
  const taken = "--color-disassembly-branch-taken";
  if (verdict.direction === "none") {
    return { iconName: "branch-through", fill: "--color-disassembly-branch-fallthrough" };
  }
  if (isCall(verdict.kind)) {
    return { iconName: "branch-call", fill: taken };
  }
  switch (verdict.direction) {
    case "back":
      return { iconName: "branch-back", fill: taken };
    case "forward":
      return { iconName: "branch-forward", fill: taken };
    case "return":
      return { iconName: "branch-return", fill: taken };
    case "unknown":
    default:
      return { iconName: "branch-unknown", fill: taken };
  }
}

/**
 * The execution-point readout, in both of its renderings.
 *
 * Both are always in the DOM; a container query on `.disassemblyWrapper` shows one and hides the
 * other, so the swap costs no JavaScript, no `ResizeObserver` and no re-render on resize. See
 * `.branchReadoutLong` in the stylesheet for why the threshold is in `ch`.
 *
 * The tooltip carries the long form unconditionally. In a wide panel that merely repeats what is
 * already on screen, which is harmless; in a narrow one it is the only place the full sentence
 * exists. Bound to the readout rather than to the row — the row has no other tooltip, so there is
 * no risk of the two-boxes-for-one-pointer problem the shared primitives warn about, and the
 * readout is its own comfortable hit area.
 */
function BranchReadout({
  verdict,
  decimalView
}: {
  verdict: BranchVerdict;
  decimalView: boolean;
}) {
  const ref = useTooltipRef();
  // --- Subscribes to the language, so the readout's prose follows a language switch
  useT();
  const { long, short } = formatBranchReadout(verdict, decimalView);
  return (
    <span
      ref={ref}
      className={classnames(styles.branchReadout, { [styles.notTaken]: !verdict.taken })}
      data-testid="branch-readout"
    >
      {/*
        * Head and detail are painted differently on purpose: the outcome - the verb and the
        * address - is what the eye should land on, and the evidence behind it is supporting text.
        * Colouring the whole string as the outcome made a green sentence of it.
        */}
      <span className={styles.branchReadoutLong} data-readout="long">
        <span className={styles.branchOutcome}>{long.head}</span>
        {long.detail && `  ·  ${long.detail}`}
      </span>
      <span className={styles.branchReadoutShort} data-readout="short">
        <span className={styles.branchOutcome}>{short.head}</span>
        {short.detail && `  ${short.detail}`}
      </span>
      <TooltipFactory refElement={ref.current} placement="bottom" offsetY={4} content={long.text} />
    </span>
  );
}

type DisassemblyRowProps = DisassemblyRowViewModelParams & {
  index: number;
  rowHeight: number;
  /**
   * Characters reserved for the hard-comment column, shared by every row in the list.
   *
   * Uniform across rows so their backgrounds all end at the same x; see the derivation in
   * `DisassemblyPanel`. 0 means no row in the listing has a comment, and the cell is omitted
   * entirely rather than rendered empty.
   */
  commentWidthCh: number;
  /**
   * Characters reserved for the bank-label column, shared by every row in the list.
   *
   * Uniform for the same reason as `commentWidthCh`; 0 means the listing has no bank column and
   * the cell is omitted entirely. Derived by `derivePartitionWidthCh`.
   */
  partitionWidthCh: number;
  /**
   * Characters reserved for the label column, shared by every row in the list.
   *
   * Defaults to `DEFAULT_LABEL_WIDTH_CH`, which fits every label a machine disassembly generates.
   * Pass `deriveLabelWidthCh(items, decimalView)` for a listing whose labels are user-named.
   */
  labelWidthCh?: number;
  /**
   * Characters reserved for the instruction column, shared by every row in the list. Defaults to
   * `DEFAULT_INSTRUCTION_WIDTH_CH`; pass `deriveInstructionWidthCh(items)` for a listing that can
   * hold pragma rows longer than that.
   */
  instructionWidthCh?: number;
  /**
   * The row belongs to an *annotated* listing (a bank or ROM page read against its sidecar): it
   * gets the leading provenance rail. Colours do not depend on it — every disassembly row uses the
   * one table of `--color-disassembly-*`, whatever view shows it.
   */
  annotated?: boolean;
  /**
   * Reserve the branch gutter on this row.
   *
   * A property of the *listing*, not of the row: when the panel is showing verdicts at all, every
   * row reserves the cell so the columns after it line up, and a row with no verdict simply leaves
   * it empty. False - the machine is not started, so there is nothing to predict - omits the cell
   * entirely and the row has exactly the geometry it always had.
   */
  showBranchGutter?: boolean;
  /**
   * This row's live branch verdict, when it branches and the machine can supply one.
   *
   * Undefined on a non-branching row, and on every row when `showBranchGutter` is false.
   */
  verdict?: BranchVerdict;
  /**
   * Reserve code coverage's cell (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md` D13): a property of
   * the listing, like `showBranchGutter`
   */
  showCoverage?: boolean;
  /** This row's coverage: undefined no data, 0 never started, -1 started (no count), n started n times */
  coverage?: number;
  /** The profiled time's share of this row's instruction, in percent (`dev/plans/PROFILER_PLAN.md` D15) */
  timeShare?: number;
  selected?: boolean;
  selectedRange?: boolean;
  /**
   * Reserve the flow gutter (`dev/plans/MEMORY_DISASSEMBLY_VIEWS_PLAN.md` §6.1): a property of the
   * listing, like `showBranchGutter`. `flow` is this row's pieces of the lanes; `flowKey` sums them
   * and the highlighted edges up for the memo.
   */
  showFlow?: boolean;
  flow?: readonly FlowPiece[];
  /** The edges drawn highlighted: the selected row's jumps */
  flowHighlight?: ReadonlySet<number>;
  /** The edge of the branch taken at PC, drawn in the verdict hue */
  flowTaken?: number;
  flowKey?: string;
  /** How many rows name this row's label, as printed (§6.1); shown after the label */
  refCount?: number;
  onRefsClick?: (item: DisassemblyItem) => void;
  /**
   * Open the breakpoint editor for this row's breakpoint.
   *
   * Supplied by the panel so the whole listing shares one callback: the disassembly view has no row
   * menu of its own, so the indicator's double-click is the way in.
   */
  onEditBreakpoint?: (breakpoint: BreakpointInfo) => void;
  /**
   * Open the row menu (Add/Remove Breakpoint, Add One-Shot Breakpoint, Run to Here, Edit
   * Breakpoint...). Stable across rows; used when no `onContextMenu` is given.
   */
  onRowMenu?: (
    target: { address: number; spec: string; breakpoint?: BreakpointInfo; item?: DisassemblyItem },
    event: MouseEvent<HTMLDivElement>
  ) => void;
  onClick?: (event: MouseEvent<HTMLDivElement>) => void;
  /**
   * A click on the row, naming its item. Stable across rows (unlike `onClick`), so a listing that
   * only needs to know *which* row was clicked keeps the rows memoized: the live view's annotation
   * shortcuts act on the row last clicked.
   */
  onRowClick?: (item: DisassemblyItem, event: MouseEvent<HTMLDivElement>) => void;
  onContextMenu?: (event: MouseEvent<HTMLDivElement>) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
};

/** The coverage cell's tooltip: how often the row ran and, when profiled, its share of the time */
function coverageTitle(t: TFunction, coverage: number, timeShare: number | undefined): string {
  const share =
    timeShare === undefined
      ? undefined
      : timeShare.toLocaleString(uiLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  if (coverage > 0) {
    return share === undefined
      ? t("panels.doc.disassemblyRow.executedTimes", { count: coverage })
      : t("panels.doc.disassemblyRow.executedTimesShare", { count: coverage, share });
  }
  return share === undefined
    ? t("panels.doc.disassemblyRow.executed")
    : t("panels.doc.disassemblyRow.executedShare", { share });
}

export const DisassemblyRow = memo(function DisassemblyRow({
  annotated = false,
  commentWidthCh,
  index,
  item,
  labelWidthCh = DEFAULT_LABEL_WIDTH_CH,
  instructionWidthCh = DEFAULT_INSTRUCTION_WIDTH_CH,
  onClick,
  onRowClick,
  onContextMenu,
  onEditBreakpoint,
  onRowMenu,
  onKeyDown,
  partitionWidthCh,
  rowHeight,
  selected,
  selectedRange,
  showBranchGutter = false,
  verdict,
  showCoverage = false,
  coverage,
  timeShare,
  showFlow = false,
  flow,
  flowHighlight,
  flowTaken,
  flowKey: _flowKey,
  refCount,
  onRefsClick,
  ...viewModelParams
}: DisassemblyRowProps) {
  const t = useT();
  // --- A rule row: where the 64K enters another slot, or an empty card slot
  if (item.separator) {
    return (
      <div
        className={classnames(styles.item, styles.separatorRow, {
          [styles.separatorEmpty]: item.separator.kind === "empty"
        })}
        style={{ height: rowHeight }}
        data-testid={`disassembly-row-${index}`}
        data-separator={item.separator.kind}
      >
        {item.separator.text}
      </div>
    );
  }
  const breakpoint = viewModelParams.breakpoint;
  // --- Address-bound and bank-relative breakpoints are both editable: the dialog authors either
  // --- shape. A source-bound one is not — it belongs to the editor's glyph margin, which places
  // --- and moves it by line. `isAuthorableBreakpoint` is the same gate the dialog's opener uses, so
  // --- the row cannot offer an edit the dialog would refuse.
  // --- Every breakpoint: a source-bound one opens the dialog in source mode (its condition and hit
  // --- rule; the editor keeps owning where it is)
  const editable = !!(onEditBreakpoint && breakpoint);
  // --- A synopsis row stands in for a comment above the code, not for an instruction: it has no
  // --- address, so there is no view model to derive and no instruction columns to render.
  const isPrefixComment = item.prefixComment !== undefined;
  const viewModel = !isPrefixComment
    ? deriveDisassemblyRowViewModel({
        ...viewModelParams,
        item
      })
    : undefined;

  // --- Data is a directive, not something the CPU runs, so it takes the directive hue rather than
  // --- the instruction one: a region the user marked as data, and a data pragma the disassembler
  // --- wrote inside code (the bytes after RST $08 / RST $28).
  const isDirective =
    (!!item.annotation?.regionType && item.annotation.regionType !== "disassemble") ||
    isDataPragma(item.instruction);
  // --- A directive's resolved operands (a `.defw` word that names a label) take the operand hue
  // --- as an instruction's do; the rest of the directive keeps the directive hue it inherits. A
  // --- directive naming nothing stays one plain run.
  const instructionParts =
    !isDirective || !!item.operandCandidates?.some((operand) => operand.resolvedText)
      ? splitInstructionOperands(viewModel?.instruction ?? "", item.operandCandidates)
      : undefined;
  const showRail = annotated && isAuthoredRow(item);
  /*
   * A synopsis paragraph is set off from the code by space at its outer edges only.
   *
   * The note is stored as one comment per line and rendered as one row per line, so the *block* is
   * a run of rows rather than a single element. `synopsisEdge` (set where those rows are built, in
   * `nexAnnotatedDisassembly`) says which end each row is, so the space lands above the first line
   * and below the last and never between them — a gap on every line would read as three separate
   * notes rather than one. A one-line synopsis is `"only"` and takes both.
   */
  const synopsisEdge = isPrefixComment ? item.annotation?.synopsisEdge : undefined;
  const spacedSynopsis = synopsisEdge === "first" || synopsisEdge === "last" || synopsisEdge === "only";

  return (
    <div
      className={classnames(styles.item, {
        [styles.even]: index % 2 == 0,
        [styles.selectedRangeItem]: selectedRange,
        [styles.selectedItem]: selected,
        [styles.execPoint]: viewModel?.execPoint,
        [styles.historyExecPoint]: viewModel?.historical,
        [styles.historyCodeChanged]: viewModel?.codeChanged,
        [styles.synopsisBlockFirst]: synopsisEdge === "first" || synopsisEdge === "only",
        [styles.synopsisBlockLast]: synopsisEdge === "last" || synopsisEdge === "only"
      })}
      data-testid={`disassembly-row-${index}`}
      data-annotation-offset={item.annotation?.bankOffset}
      data-annotation-length={item.annotation?.byteLength}
      data-annotation-region={item.annotation?.regionType}
      data-selected={selected ? "true" : undefined}
      data-selected-range={selectedRange ? "true" : undefined}
      data-history-exec={viewModel?.historical ? "true" : undefined}
      title={
        viewModel?.codeChanged
          ? t("panels.doc.disassemblyRow.historyCodeChanged")
          : viewModel?.historical
            ? t("panels.doc.disassemblyRow.historyCursor")
            : undefined
      }
      data-synopsis-edge={synopsisEdge}
      onClick={onClick ?? (onRowClick ? (event) => onRowClick(item, event) : undefined)}
      onContextMenu={
        onContextMenu ??
        (onRowMenu && viewModel
          ? (event) =>
              onRowMenu(
                {
                  address: viewModel.address,
                  spec:
                    typeof viewModel.breakpointAddress === "number"
                      ? `$${toHexa4(viewModel.breakpointAddress)}`
                      : viewModel.breakpointAddress,
                  breakpoint,
                  item
                },
                event
              )
          : undefined)
      }
      onKeyDown={onKeyDown}
      aria-selected={selected || selectedRange || undefined}
      tabIndex={onClick || onRowClick || onContextMenu || onKeyDown ? 0 : undefined}
      /*
       * The edge rows of a synopsis block are the one kind of row the stylesheet sizes.
       *
       * They are taller than a listing row by the gap that sets the note off from the code, and the
       * app sets `box-sizing: border-box` universally (`assets/styles/index.css`) — so the gap has
       * to be *added to* the declared height, not just padded into it, or it is taken out of the
       * text's own box and nothing moves. The arithmetic lives with the gap it depends on, in
       * `.synopsisBlockFirst` / `.synopsisBlockLast`; an inline height here would beat those rules
       * and is therefore withheld. `--row-size-disassembly` and this prop are the same number from
       * the same `getRowSizes`, so the rows still line up.
       */
      style={spacedSynopsis ? undefined : { height: rowHeight }}
    >
      {/*
        * Rendered on every annotated row, lit only on the authored ones, so the columns after it sit
        * at the same x down the whole listing rather than shifting where the rail happens to appear.
        */}
      {annotated && (
        <span
          className={classnames(styles.annotationRail, {
            [styles.authored]: showRail,
            [styles.toolRegion]: !!item.annotation?.regionOrigin && !showRail
          })}
          data-authored={showRail ? "true" : undefined}
          data-region-origin={item.annotation?.regionOrigin}
          title={
            item.annotation?.regionOrigin === "auto"
              ? t("panels.doc.disassemblyRow.regionFromCoverage")
              : item.annotation?.regionOrigin === "skool"
                ? t("panels.doc.disassemblyRow.regionFromSkool")
                : undefined
          }
        />
      )}
      {isPrefixComment ? (
        <div
          className={classnames(styles.synopsisCommentLine, styles.annotationComment)}
        >
          ; {item.prefixComment}
        </div>
      ) : (
        <>
          <LabelSeparator />
          {/*
            * The kind flags are passed, not merely displayed.
            *
            * `BreakpointIndicator` builds its `bp-set` / `bp-del` / `bp-en` commands from these,
            * so a gutter showing a memory breakpoint while claiming it is an execution one issued
            * `bp-del $8000` for a breakpoint whose key is `$8000 R` — no match, nothing removed,
            * and a dot that could not be clicked away. Watchpoints on a NEX bank made that
            * reachable; the live view could hit it too.
            *
            * `showType` stays off: the gutter is one 16px cell, and a second glyph beside it would
            * change every row's geometry. The kind is named in the indicator's tooltip instead, and
            * `selectRowBreakpoint` prefers an execution breakpoint when a row has both, so the
            * common case is the one the column is about.
            */}
          <BreakpointIndicator
            showType={false}
            partition={viewModel.breakpointPartition}
            address={viewModel.breakpointAddress}
            hasBreakpoint={viewModel.hasBreakpoint}
            current={viewModel.execPoint}
            disabled={viewModelParams.breakpoint?.disabled ?? false}
            memoryRead={breakpoint?.memoryRead}
            memoryWrite={breakpoint?.memoryWrite}
            ioRead={breakpoint?.ioRead}
            ioWrite={breakpoint?.ioWrite}
            ioMask={breakpoint?.ioMask}
            onEdit={editable ? () => onEditBreakpoint(breakpoint) : undefined}
            conditional={isConditionalBreakpoint(breakpoint)}
            inactive={isInactiveBreakpoint(breakpoint)}
            filterLines={breakpoint ? breakpointFilterLines(breakpoint) : undefined}
            glyph={breakpoint ? breakpointGlyphOf(breakpoint) : undefined}
            oneShot={breakpoint?.oneShot}
            length={breakpoint?.length}
            oneShotCommand={oneShotCommandOf(breakpoint, viewModelParams.partitionLabels)}
          />
          {showFlow && (
            <FlowCell pieces={flow} highlight={flowHighlight} taken={flowTaken} />
          )}
          {/*
            * Rendered whenever the listing has a bank column at all, not merely when *this* row has
            * a label, and at the column's shared width rather than this row's own. See
            * `derivePartitionWidthCh`.
            */}
          {partitionWidthCh > 0 && (
            <PartitionPrefix label={viewModel.partitionLabel} width={partitionWidthCh} />
          )}
          {/*
            * M2: `ch`, not px. Capacity is preserved from the px these replace, measured at the
            * row's own 12.8px Iosevka (1ch = 6.4px): 48 -> 8ch, 40 -> 7ch, 140 -> 22ch,
            * 100 -> 16ch, 60 -> 10ch, 160 -> 25ch. The address column is the roomiest of them —
            * 7ch holding a 4-character address — so there is slack to reclaim if these are ever
            * sized to content.
            */}
          <AddressLabel
            text={viewModel.addressText}
            width={viewModelParams.decimalView ? 8 : 7}
            className={styles.disassemblyAddress}
          />
          <Secondary
            text={viewModel.opCodes}
            width={viewModelParams.decimalView ? "22ch" : "16ch"}
            className={styles.disassemblyOpcodes}
          />
          {/* --- An explicit `ch` string: a bare number means px to `controls/layout`'s cells. */}
          <Label
            text={viewModel.labelText}
            width={`${labelWidthCh}ch`}
            tooltip={describeLabelOrigin(item)}
            className={
              item.labelSource === "rom" ? styles.romLabel : styles.annotationLabel
            }
          />
          {refCount !== undefined && (
            <span
              className={classnames(styles.refCount, { [styles.refCountNone]: !refCount })}
              title={t("panels.doc.disassemblyRow.references", { count: refCount })}
              onClick={
                onRefsClick
                  ? (event) => {
                      event.stopPropagation();
                      onRefsClick(item);
                    }
                  : undefined
              }
            >
              {refCount ? `◂ ${refCount}` : ""}
            </span>
          )}
          <div className={styles.tstates}>{viewModel.tstates}</div>
          {/*
            * Rendered on every row once the listing has verdicts at all, empty where the row does
            * not branch - see `showBranchGutter`. The dimming that separates a speculative verdict
            * from the certain one at PC lives in the stylesheet, keyed off `.execPoint`, so it is
            * not restated per row here.
            */}
          {showCoverage && (
            <span
              className={classnames(styles.coverageCell, { [styles.covered]: !!coverage })}
              data-coverage={coverage === undefined ? undefined : coverage === 0 ? "none" : "covered"}
              title={
                coverage === undefined || coverage === 0
                  ? undefined
                  : coverageTitle(t, coverage, timeShare)
              }
            />
          )}
          {showBranchGutter && (
            <span
              className={styles.branchGutter}
              data-branch={verdict?.direction}
              /*
               * The glyph actually chosen, not just the direction it came from.
               *
               * `data-branch` alone cannot say which mark is on screen now that a call is drawn by
               * kind rather than by direction. Exposing the resolved name keeps a test, and the
               * screenshot recipe, able to ask what the row really shows instead of re-deriving it.
               */
              data-branch-glyph={verdict ? branchGlyphFor(verdict).iconName : undefined}
            >
              {verdict && (
                <Icon
                  iconName={branchGlyphFor(verdict).iconName}
                  fill={branchGlyphFor(verdict).fill}
                  width={12}
                  height={12}
                />
              )}
            </span>
          )}
          <Value
            text={viewModel.instruction}
            width={`${instructionWidthCh}ch`}
            tooltip={
              isInstructionClipped(viewModel.instruction, instructionWidthCh)
                ? viewModel.instruction
                : undefined
            }
            className={classnames(
              isDirective ? styles.annotationDirective : styles.disassemblyInstruction,
              isInstructionClipped(viewModel.instruction, instructionWidthCh) &&
                styles.instructionClipped
            )}
          >
            {/*
              * One wrapper around every part, rather than the parts as direct children.
              *
              * The cell is `display: flex` (`DataValue`), so direct children would make each run
              * its own *anonymous flex item* — a block box, which drops the white space at the end
              * of its line. That is what rendered `jp Start` as `jpStart`: the space belongs to the
              * `"jp "` run that precedes the tinted operand. Inside one wrapper the runs share a
              * single inline formatting context, so the space between them is ordinary inter-word
              * space and survives.
              */}
            {instructionParts && (
              <span className={styles.instructionRun}>
                {instructionParts.map((part, partIndex) =>
                  typeof part === "string" ? (
                    part
                  ) : (
                    <span key={partIndex} className={styles.annotationOperand}>
                      {part.label}
                    </span>
                  )
                )}
              </span>
            )}
          </Value>
          {/*
            * The execution-point readout. Only at PC, where the verdict is fact rather than a guess
            * about flags that have not happened yet — every other row is carried by the quiet
            * gutter glyph alone.
            */}
          {showBranchGutter && verdict && viewModel.execPoint && (
            <BranchReadout verdict={verdict} decimalView={viewModelParams.decimalView} />
          )}
          {/*
            * Rendered on every row once any row in the listing has a comment, and at the same width
            * on all of them, so a row without one still ends where its neighbours do. Sizing it to
            * its own text is what left the stripes ragged.
            */}
          {commentWidthCh > 0 && (
            <Secondary
              text={item.hardComment ? "; " + item.hardComment : ""}
              width={`${commentWidthCh}ch`}
              className={styles.annotationComment}
            />
          )}
        </>
      )}
    </div>
  );
});

/**
 * One row's slice of the flow gutter: each lane that crosses it, and the jumps that leave or arrive
 * here, drawn in an SVG as tall as the row. Lane 0 is innermost, next to the address. A stub is a
 * short line out of the row towards where the jump goes; an arrow into the row marks a target.
 */
function FlowCell({
  pieces,
  highlight,
  taken
}: {
  pieces?: readonly FlowPiece[];
  highlight?: ReadonlySet<number>;
  taken?: number;
}) {
  const laneX = (lane: number) => `${((FLOW_LANES - Math.min(lane, FLOW_LANES - 1) - 0.5) / FLOW_LANES) * 100}%`;
  const classOf = (piece: FlowPiece) =>
    classnames(styles.flowLine, {
      [styles.flowConditional]: piece.conditional,
      [styles.flowSelected]: highlight?.has(piece.edge),
      [styles.flowTaken]: taken === piece.edge
    });
  return (
    <span className={styles.flowGutter} aria-hidden>
      {pieces?.length ? (
        <svg width="100%" height="100%">
          {pieces.map((piece, i) => {
            const x = laneX(piece.lane);
            const cls = classOf(piece);
            switch (piece.kind) {
              case "pass":
                return <line key={i} className={cls} x1={x} x2={x} y1="0%" y2="100%" />;
              case "source":
              case "target":
                return (
                  <g key={i}>
                    <line className={cls} x1={x} x2="100%" y1="50%" y2="50%" />
                    <line className={cls} x1={x} x2={x} y1="50%" y2={piece.down ? "100%" : "0%"} />
                  </g>
                );
              case "stubOut":
              case "stubIn":
                return (
                  <g key={i}>
                    <line className={cls} x1="70%" x2="100%" y1="50%" y2="50%" />
                    <line className={cls} x1="70%" x2="70%" y1="50%" y2={piece.down ? "100%" : "0%"} />
                  </g>
                );
              default:
                return null;
            }
          })}
        </svg>
      ) : null}
      {pieces?.some((p) => p.kind === "target" || p.kind === "stubIn") && (
        <span
          className={classnames(styles.flowArrow, {
            [styles.flowSelected]: pieces.some((p) => (p.kind === "target" || p.kind === "stubIn") && highlight?.has(p.edge)),
            [styles.flowTaken]: pieces.some((p) => (p.kind === "target" || p.kind === "stubIn") && p.edge === taken)
          })}
        >
          ▸
        </span>
      )}
    </span>
  );
}
