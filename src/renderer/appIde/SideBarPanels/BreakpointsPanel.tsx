import { InstructionText } from "@renderer/controls/data/DisassemblyText";
import type { BreakpointInfo } from "@abstractions/BreakpointInfo";

import { Label } from "@renderer/controls/layout/Label";
import { Value } from "@renderer/controls/layout/Value";
import { Secondary } from "@renderer/controls/layout/Secondary";
import { useSelector } from "@renderer/core/RendererProvider";
import { MachineControllerState } from "@abstractions/MachineControllerState";
import { useState, useRef, useEffect, useMemo } from "react";
import { BreakpointIndicator } from "../DocumentPanels/BreakpointIndicator";
import { useEmuStateListener } from "../useStateRefresh";
import { reportRefreshError } from "@renderer/machineRebuildRejections";
import styles from "./BreakpointsPanel.module.scss";
import { getBreakpointAddressSpec, getBreakpointStorageKey } from "@common/utils/breakpoints";
import { toHexa2, toHexa4 } from "../services/ide-commands";

/** A palette value (9-bit colour, priority bits 9-10) as three hex digits */
const toHexa3 = (value: number) => (value & 0x7ff).toString(16).toUpperCase().padStart(3, "0");
import { useEmuApi } from "@renderer/core/EmuApi";
import {
  CopperHitEvent,
  CpuState,
  isZ80CpuState,
  NextRegWriteEvent,
  PaletteWriteEvent,
  SpriteWriteEvent
} from "@common/messaging/EmuApi";
import { VirtualizedList } from "@renderer/controls/VirtualizedList";
import classnames from "classnames";
import { TooltipFactory, useTooltipRef } from "@renderer/controls/Tooltip";
import { useAppServices } from "@renderer/appIde/services/AppServicesProvider";
import { MemorySection } from "../disassemblers/common-types";
import { cpuKindOf, createDisassembler } from "../disassemblers/createDisassembler";
import { MemorySectionType } from "@abstractions/MemorySection";
import { DataRow, EmptyState, SectionHeader } from "@renderer/controls/data";
import { Icon } from "@renderer/controls/Icon";
import { useGlobalSetting } from "@renderer/core/RendererProvider";
import { useMainApi } from "@renderer/core/MainApi";
import { SETTING_IDE_BP_GROUP_BY_KIND } from "@common/settings/setting-const";
import {
  BREAKPOINT_GROUP_ICONS,
  BREAKPOINT_GROUP_TITLES,
  groupBreakpoints,
  logpointSections
} from "../utils/breakpoint-grouping";
import { Checkbox } from "@renderer/controls/Checkbox";
import { setLogpointGroupsAction } from "@common/state/actions";
import { useDispatch } from "@renderer/core/RendererProvider";
import { isLogpoint, withoutBreakpointRuntimeState } from "@common/utils/breakpoint-filters";
import { setCommentBreakpointsEnabled } from "../utils/annotation-state";
import { commentKindOf } from "@common/utils/source-annotations";
import { onBreakpointReveal } from "../utils/breakpoint-reveal";
import {
  symbolAtAddress,
  watchCoversAddress,
  watchSpecForRange
} from "../utils/watch-watchpoints";
import { integerSymbolsOf } from "@common/utils/breakpoint-condition/integer-symbols";
import type { VirtualizedListApi } from "@renderer/controls/VirtualizedList";
import {
  ONE_SHOT_GESTURE,
  asOneShot,
  asRegular
} from "@renderer/features/editor/monaco/marginBreakpointMenu";
import { isAnnotationBreakpoint } from "@common/utils/breakpoint-scope";
import type { LogpointGroupState } from "@abstractions/BreakpointInfo";
import regStyles from "@renderer/controls/data/Registers.module.scss";
import type { MouseEvent as ReactMouseEvent, ReactNode } from "react";
import {
  ContextMenu,
  ContextMenuItem,
  ContextMenuSeparator,
  useContextMenuState
} from "@controls/ContextMenu";
import { IconButton } from "@renderer/controls/IconButton";
import { useConfirmPort } from "@mvc/dialogs/useDialogPorts";
import { useBreakpointDialog } from "../dialogs/useBreakpointDialog";
import { isAuthorableBreakpoint } from "../utils/breakpoint-form";
import {
  isCopperBreakpoint,
  isInterruptStop,
  isDmaStop,
  isPaletteStop,
  isNextRegBreakpoint,
  isSpriteBreakpoint,
  spriteAttrMaskOf
} from "@common/utils/breakpoint-scope";
import { dmaStopOf, matchesDmaStop, type DmaHit } from "@common/zxnext/dma/dmaStops";
import {
  describePaletteWriter,
  matchesPaletteStop,
  PALETTE_DEVICE_NAMES,
  paletteStopOf
} from "@common/zxnext/palette/paletteStops";
import { interruptStopOf, matchesInterruptStop } from "@common/zxnext/interrupts/interruptStops";
import type { InterruptStopEvent } from "@common/zxnext/interrupts/interruptState";
import {
  describeSpriteWriteOrigin,
  formatSpriteAttrList,
  SPRITE_ATTR_ALL,
  SPRITE_ATTRIBUTE_LABELS
} from "@common/zxnext/sprites/spriteBreakpoints";
import {
  copperWordAt,
  decodeCopperWord,
  formatCopperInstruction
} from "@common/zxnext/copper/copperDecoder";
// --- Register names: the union of every core's set (`dev/ai/zxnext-models.md` D5)
import { nextRegUnion } from "@emu/machines/zxNext/nextRegSets";
import { formatHitSpec } from "@common/utils/breakpoint-filters";
import { logGroupOf } from "@common/utils/breakpoint-condition/logpoint-template";
import {
  breakpointFilterLines,
  breakpointGlyphOf,
  isConditionalBreakpoint,
  isInactiveBreakpoint
} from "../utils/breakpoint-filter-text";
import { useT, type TFunction } from "@common/i18n/useT";
import type { MessageKey } from "@common/i18n/keys.generated";

/*
 * M2: `ch`, not px. Capacity preserved from the px widths at the panel's old 12.8px size (px / 6.4),
 * so the columns keep the room they had while no longer being tuned to one font.
 */
const RESOLVED_WIDTH = "13ch"; // 80px / 6.4 = 12.5
const OP_ADDR_WIDTH = "8ch"; // 52px / 6.4 = 8.125

/**
 * What a breakpoint row says when you hover it.
 *
 * The panel packs a lot into a narrow row — an indicator whose shape encodes the type, one or two
 * addresses, and a disassembled instruction — so the tooltip is where those are named. It folds in
 * the "go to source" hint that used to live on the address label alone, because the row now owns the
 * tooltip and two nested tooltips would both try to show.
 */
/**
 * The NextReg write the machine last stopped on, or `undefined`.
 *
 * Only a Next's CPU state carries this; the `in` test keeps the one place that needs it honest
 * when `CpuState` gains members for other CPUs.
 */
const nextRegWriteOf = (state?: CpuState) =>
  state && "lastNextRegWrite" in state ? state.lastNextRegWrite : undefined;

/** The Copper instruction the machine last stopped on, or `undefined`; see `nextRegWriteOf`. */
const copperHitOf = (state?: CpuState): CopperHitEvent | undefined =>
  state && "lastCopperHit" in state ? state.lastCopperHit : undefined;

/** The sprite attribute write the machine last stopped on, or `undefined`; see `nextRegWriteOf`. */
const spriteWriteOf = (state?: CpuState): SpriteWriteEvent | undefined =>
  state && "lastSpriteWrite" in state ? state.lastSpriteWrite : undefined;

/** The interrupt event the machine last stopped on, or `undefined`; see `nextRegWriteOf`. */
const interruptStopOfState = (state?: CpuState): InterruptStopEvent | undefined =>
  state && "lastInterruptStop" in state ? state.lastInterruptStop : undefined;

/** The palette write or flip the machine last stopped on, or `undefined`; see `nextRegWriteOf`. */
const paletteWriteOf = (state?: CpuState): PaletteWriteEvent | undefined =>
  state && "lastPaletteWrite" in state ? state.lastPaletteWrite : undefined;

/** Did the machine stop on a write or flip this palette breakpoint matches? */
const isPaletteStopCurrent = (bp: BreakpointInfo, state?: CpuState): boolean => {
  const hit = paletteWriteOf(state);
  const stop = paletteStopOf(bp.paletteStop);
  return !!hit && !!stop && matchesPaletteStop(stop, hit);
};

/** The DMA event the machine last stopped on, or `undefined`; see `nextRegWriteOf`. */
const dmaStopOfState = (state?: CpuState): (DmaHit & { partition?: number }) | undefined =>
  state && "lastDmaStop" in state ? state.lastDmaStop : undefined;

/** Did the machine stop on an event this DMA stop matches? */
const isDmaStopCurrent = (bp: BreakpointInfo, state?: CpuState): boolean => {
  const hit = dmaStopOfState(state);
  const stop = dmaStopOf(bp.dmaStop);
  return !!hit && !!stop && matchesDmaStop(stop, hit, Number.MAX_SAFE_INTEGER);
};

/** Did the machine stop on an event this interrupt stop matches? */
const isInterruptStopCurrent = (bp: BreakpointInfo, state?: CpuState): boolean => {
  const event = interruptStopOfState(state);
  const stop = interruptStopOf(bp.interruptStop);
  return !!event && !!stop && matchesInterruptStop(stop, event, Number.MAX_SAFE_INTEGER);
};

/** What a sprite breakpoint watches, for its row and tooltip: `attr 0,1 (X, Y)` or `all attributes`. */
const spriteAttrText = (t: TFunction, bp: BreakpointInfo): string => {
  const mask = spriteAttrMaskOf(bp);
  if (mask === SPRITE_ATTR_ALL) return t("panels.side.breakpoints.allAttributes");
  const names = SPRITE_ATTRIBUTE_LABELS.filter((_, a) => mask & (1 << a)).join("; ");
  return `attr ${formatSpriteAttrList(mask)} (${names})`;
};

/** A Next Register's documented name, for the row and the tooltip. */
const nextRegName = (t: TFunction, reg: number | undefined): string => {
  if (reg === undefined) return "";
  const described = nextRegUnion().find((d) => d.id === reg);
  return described ? described.description : t("panels.side.breakpoints.undocumentedRegister");
};

/** The first tooltip line of each breakpoint kind, as a breakpoint and as a logpoint */
type BreakpointKindId =
  | "nextReg"
  | "copper"
  | "sprite"
  | "interrupt"
  | "dma"
  | "palette"
  | "memRead"
  | "memWrite"
  | "ioRead"
  | "ioWrite"
  | "exec";
const KIND_TITLES: Record<BreakpointKindId, { breakpoint: MessageKey; logpoint: MessageKey }> = {
  interrupt: { breakpoint: "panels.side.breakpoints.title.interrupt", logpoint: "panels.side.breakpoints.title.interruptLog" },
  dma: { breakpoint: "panels.side.breakpoints.title.dma", logpoint: "panels.side.breakpoints.title.dmaLog" },
  palette: { breakpoint: "panels.side.breakpoints.title.palette", logpoint: "panels.side.breakpoints.title.paletteLog" },
  nextReg: { breakpoint: "panels.side.breakpoints.title.nextReg", logpoint: "panels.side.breakpoints.title.nextRegLog" },
  copper: { breakpoint: "panels.side.breakpoints.title.copper", logpoint: "panels.side.breakpoints.title.copperLog" },
  sprite: { breakpoint: "panels.side.breakpoints.title.sprite", logpoint: "panels.side.breakpoints.title.spriteLog" },
  memRead: { breakpoint: "panels.side.breakpoints.title.memRead", logpoint: "panels.side.breakpoints.title.memReadLog" },
  memWrite: { breakpoint: "panels.side.breakpoints.title.memWrite", logpoint: "panels.side.breakpoints.title.memWriteLog" },
  ioRead: { breakpoint: "panels.side.breakpoints.title.ioRead", logpoint: "panels.side.breakpoints.title.ioReadLog" },
  ioWrite: { breakpoint: "panels.side.breakpoints.title.ioWrite", logpoint: "panels.side.breakpoints.title.ioWriteLog" },
  exec: { breakpoint: "panels.side.breakpoints.title.exec", logpoint: "panels.side.breakpoints.title.execLog" }
};

/** ` in BANK`: the partition a hit was paged in, or nothing */
const pagedIn = (t: TFunction, partition: number | undefined, partitionLabels?: Record<number, string>) =>
  partition === undefined
    ? undefined
    : t("panels.side.breakpoints.pagedIn", { partition: partitionLabels?.[partition] ?? partition });

const breakpointTooltip = (
  t: TFunction,
  bp: BreakpointInfo,
  addrKey: string,
  instruction: string,
  isWatchpoint: boolean,
  lastWrite?: NextRegWriteEvent,
  partitionLabels?: Record<number, string>,
  copperHit?: CopperHitEvent,
  spriteWrite?: SpriteWriteEvent,
  paletteWrite?: PaletteWriteEvent
): string => {
  const nextRegKind = isNextRegBreakpoint(bp);
  const copperKind = isCopperBreakpoint(bp);
  const spriteKind = isSpriteBreakpoint(bp);
  const kind: BreakpointKindId = nextRegKind
    ? "nextReg"
    : copperKind
      ? "copper"
      : spriteKind
        ? "sprite"
        : isInterruptStop(bp)
          ? "interrupt"
          : isDmaStop(bp)
          ? "dma"
          : isPaletteStop(bp)
          ? "palette"
          : bp.memoryRead
          ? "memRead"
          : bp.memoryWrite
            ? "memWrite"
            : bp.ioRead
              ? "ioRead"
              : bp.ioWrite
                ? "ioWrite"
                : "exec";
  // --- "at" reads wrong for a shape that is not at anywhere: the messages say "on" for those.
  const comment = isAnnotationBreakpoint(bp);
  const titles = KIND_TITLES[kind];
  const lines = comment
    ? [
        t("panels.side.breakpoints.title.comment", {
          kind: bp.annotationKind ?? "LOGPOINT",
          file: bp.resource,
          line: bp.line
        })
      ]
    : [t(isLogpoint(bp) ? titles.logpoint : titles.breakpoint, { target: addrKey })];
  if (spriteKind) {
    lines.push(t("panels.side.breakpoints.watches", { what: spriteAttrText(t, bp) }));
    lines.push(t("panels.side.breakpoints.spriteContract"));
    if (spriteWrite?.sprite === bp.spriteIndex) {
      const args = {
        attribute: spriteWrite.attribute,
        old: `$${toHexa2(spriteWrite.oldValue)}`,
        new: `$${toHexa2(spriteWrite.newValue)}`,
        origin: describeSpriteWriteOrigin(spriteWrite.origin),
        pc: `$${toHexa4(spriteWrite.pc)}`
      };
      const paged = pagedIn(t, spriteWrite.partition, partitionLabels);
      lines.push(
        paged
          ? t("panels.side.breakpoints.spriteHitPaged", { ...args, paged })
          : t("panels.side.breakpoints.spriteHit", args)
      );
    }
  }
  if (isInterruptStop(bp)) {
    lines.push(t("panels.side.breakpoints.interruptContract"));
  }
  if (isDmaStop(bp)) {
    lines.push(t("panels.side.breakpoints.dmaContract"));
  }
  if (isPaletteStop(bp)) {
    lines.push(t("panels.side.breakpoints.paletteContract"));
    if (bp.paletteCopper) lines.push(t("panels.side.breakpoints.paletteCopper"));
    if (bp.paletteChanged) lines.push(t("panels.side.breakpoints.paletteChanged"));
    const stop = paletteStopOf(bp.paletteStop);
    if (paletteWrite && stop && matchesPaletteStop(stop, paletteWrite)) {
      const common = {
        device: PALETTE_DEVICE_NAMES[paletteWrite.slot & 0x03],
        writer: describePaletteWriter(paletteWrite),
        pc: `$${toHexa4(paletteWrite.pc)}`
      };
      const paged = pagedIn(t, paletteWrite.partition, partitionLabels);
      if (paletteWrite.kind === "live") {
        const args = { ...common, bank: paletteWrite.newValue + 1 };
        lines.push(
          paged
            ? t("panels.side.breakpoints.paletteFlipPaged", { ...args, paged })
            : t("panels.side.breakpoints.paletteFlip", args)
        );
      } else {
        const args = {
          ...common,
          bank: (paletteWrite.slot >> 2) + 1,
          index: `$${toHexa2(paletteWrite.index)}`,
          old: `$${toHexa3(paletteWrite.oldValue)}`,
          new: `$${toHexa3(paletteWrite.newValue)}`
        };
        lines.push(
          paged
            ? t("panels.side.breakpoints.paletteHitPaged", { ...args, paged })
            : t("panels.side.breakpoints.paletteHit", args)
        );
      }
    }
  }
  if (copperKind) {
    if (instruction) lines.push(instruction);
    lines.push(t("panels.side.breakpoints.copperContract"));
    if (copperHit?.index === bp.copperIndex) {
      const args = { line: copperHit.line, hc: copperHit.hc, pc: `$${toHexa4(copperHit.pc)}` };
      const paged = pagedIn(t, copperHit.partition, partitionLabels);
      lines.push(
        paged
          ? t("panels.side.breakpoints.copperHitPaged", { ...args, paged })
          : t("panels.side.breakpoints.copperHit", args)
      );
    }
  }
  if (nextRegKind) {
    lines.push(nextRegName(t, bp.nextReg));
    lines.push(
      t(bp.nextRegCopper ? "panels.side.breakpoints.nextRegCpuAndCopper" : "panels.side.breakpoints.nextRegCpuOnly")
    );
    // --- The contract, in the second place a user can meet it. The dialog says the same.
    lines.push(t("panels.side.breakpoints.nextRegContract"));
    if (lastWrite?.reg === bp.nextReg) {
      // --- Where it came from, while the row is still showing the hit. On `$02` this is the only
      // --- place it survives: resuming applies the reset and takes the address and paging with it.
      const where = `$${toHexa4(lastWrite.pc)}`;
      const paged = pagedIn(t, lastWrite.partition, partitionLabels);
      const byCopper = lastWrite.origin === "copper";
      lines.push(
        paged
          ? t(byCopper ? "panels.side.breakpoints.writtenByCopperPaged" : "panels.side.breakpoints.writtenAtPaged", {
              where,
              paged
            })
          : t(byCopper ? "panels.side.breakpoints.writtenByCopper" : "panels.side.breakpoints.writtenAt", { where })
      );
    }
  }
  if (bp.disabled) lines.push(t("panels.side.breakpoints.disabled"));
  // --- The condition, the hit rule, the live count and why a condition may not be stopping
  lines.push(...breakpointFilterLines(bp));
  if (bp.resolvedAddress !== undefined) {
    lines.push(
      t("panels.side.breakpoints.resolvesTo", { address: `$${toHexa4(bp.resolvedAddress)} (${bp.resolvedAddress})` })
    );
  }
  if ((bp.exec || isWatchpoint) && instruction) lines.push(instruction);
  if (bp.resource !== undefined && bp.line !== undefined) {
    lines.push(t("panels.side.breakpoints.clickToGo", { file: bp.resource.split("/").pop(), line: bp.line }));
  }
  // --- A comment's breakpoint is the build's: read-only here, but an ASSERTION or WPMEM one can
  // --- be disabled for the session (S3)
  if (comment) {
    if (bp.annotationKind === "WPMEM" && bp.address !== undefined) {
      const end = bp.address + (bp.length ?? 1) - 1;
      const range = end === bp.address ? `$${toHexa4(bp.address)}` : `$${toHexa4(bp.address)}-$${toHexa4(end)}`;
      lines.push(
        t(bp.memoryRead ? "panels.side.breakpoints.watchesReads" : "panels.side.breakpoints.watchesWrites", { range })
      );
    }
    lines.push(t("panels.side.breakpoints.hint.goToComment"));
    lines.push(t("panels.side.breakpoints.hint.commentMenu"));
    return lines.join("\n");
  }
  // --- The indicator's own action hints, folded in: it renders with `noTooltip` here so that its
  // --- two tooltips do not fire on top of this one.
  lines.push(t(bp.disabled ? "panels.side.breakpoints.hint.checkToEnable" : "panels.side.breakpoints.hint.uncheckToDisable"));
  lines.push(t("panels.side.breakpoints.hint.removeIndicator"));
  // --- The row's own gestures. Every row is editable: a source-bound one opens in source mode,
  // --- where its condition and hit rule are editable and its place stays the editor's.
  lines.push(t("panels.side.breakpoints.hint.rowMenu"));
  lines.push(
    t(isAuthorableBreakpoint(bp) ? "panels.side.breakpoints.hint.doubleClickEdit" : "panels.side.breakpoints.hint.doubleClickEditFilter")
  );
  return lines.join("\n");
};

/**
 * A breakpoint row whose tooltip covers the whole row.
 *
 * Same shape as `TipRow` in `MemMappingPanel`: `DataRow` forwards its ref, `TooltipFactory` binds to
 * whatever element it is handed, and it renders nothing inline (it portals only while visible) so it
 * is safe as a child of the row's flex container.
 */
const BreakpointRow = ({
  tooltip,
  children,
  onContextMenu,
  onDoubleClick,
  revealed
}: {
  tooltip: string;
  children: ReactNode;
  onContextMenu?: (e: ReactMouseEvent) => void;
  onDoubleClick?: () => void;
  /** Just revealed from elsewhere (a Watch row's watchpoint mark, W4): briefly marked. */
  revealed?: boolean;
}) => {
  const ref = useTooltipRef<HTMLDivElement>();

  return (
    <DataRow
      hoverable
      ref={ref}
      xclass={revealed ? styles.revealedRow : undefined}
      onContextMenu={onContextMenu}
      onDoubleClick={onDoubleClick}
    >
      {children}
      <TooltipFactory
        refElement={ref.current}
        placement="right"
        offsetX={0}
        offsetY={0}
        showDelay={100}
        content={tooltip}
      />
    </DataRow>
  );
};

/** A breakpoint plus the instruction disassembled at its address. See `bps` below. */
type BreakpointRowModel = BreakpointInfo & { instruction: string };

export const BreakpointsPanel = () => {
  const t = useT();
  const emuApi = useEmuApi();
  const confirmPort = useConfirmPort();
  const openBreakpointDialog = useBreakpointDialog();
  /*
   * Each breakpoint carries its own disassembled instruction.
   *
   * These were two parallel structures — `bps` in state and `disassLines` in a ref — matched only by
   * row index. The ref was filled in place across an `await` per breakpoint while `bps` still held
   * the *previous* list, so any render landing inside that window drew the new instructions against
   * the old rows, silently and only while the list was changing. Pairing them makes the two
   * impossible to desynchronise: there is one state value and one update.
   */
  const [bps, setBps] = useState<BreakpointRowModel[]>([]);
  const [partitionLabels, setPartitionLabels] = useState<Record<number, string>>({});
  const [lastCpuState, setLastCpuState] = useState<CpuState>();
  const [menuState, menuApi] = useContextMenuState();
  // --- The row the context menu was opened on. A breakpoint has no id, so the row itself is held
  // --- rather than a key that the next refresh could invalidate.
  const [menuTarget, setMenuTarget] = useState<BreakpointInfo>();
  // --- The comment row menu (S3, §4.8)
  const [commentMenuState, commentMenuApi] = useContextMenuState();
  const [commentMenuTarget, setCommentMenuTarget] = useState<BreakpointInfo>();
  const commentSwitches = useSelector((s) => s.sourceComments);
  // --- The Watch link (W4, W5)
  const watchExpressions = useSelector((s) => s.watchExpressions);
  const compilationResult = useSelector((s) => s.compilation?.result);
  const buildSymbols = useMemo(
    () => integerSymbolsOf((compilationResult as { symbols?: Record<string, unknown> })?.symbols),
    [compilationResult]
  );
  const listApi = useRef<VirtualizedListApi>(null);
  const [revealedKey, setRevealedKey] = useState<string>();
  const mainApi = useMainApi();
  const grouped = useGlobalSetting(SETTING_IDE_BP_GROUP_BY_KIND) as boolean;
  const machineId = useSelector((s) => s.emulatorState?.machineId);
  const machineState = useSelector((s) => s.emulatorState?.machineState);
  const bpsVersion = useSelector((s) => s.emulatorState?.breakpointsVersion);
  // --- Live hit counts: dispatched by the emulator at most every 10 frames while running (§4.5)
  const hitsVersion = useSelector((s) => s.emulatorState?.breakpointHitsVersion);
  const pcValue = useRef(-1);
  const logGroupState = useSelector((s) => s.logpointGroups);
  const dispatch = useDispatch();
  const { ideCommandsService } = useAppServices();

  // --- Gets the address to display in the context of the breakpoint
  const getBpAddress = (bp: BreakpointInfo): number => {
    if (bp.memoryRead || bp.memoryWrite || bp.ioRead || bp.ioWrite) {
      return lastCpuState?.opStartAddress ?? -1;
    }
    return bp.address ?? -1;
  };

  // --- This function queries the breakpoints from the emulator
  const refreshBreakpoints = async () => {
    // --- Get breakpoint information
    const bpState = await emuApi.listBreakpoints();
    const cpuState = await emuApi.getCpuState();
    setLastCpuState(cpuState);
    pcValue.current = cpuState.pc;

    // --- Any memory information received?
    if (!bpState.memorySegments) return;

    // --- Each breakpoint's memory sample, in an address space of its own: two CPUs' breakpoints (the
    // --- C64's and its drive 8's) can name the same address with different bytes there
    // --- (Another CPU's breakpoint with no sample shows no instruction rather than a zero byte's)
    const memorySample = (index: number, addr: number, otherCpu: boolean): Uint8Array | undefined => {
      const memSegment = bpState.memorySegments![index] ?? [];
      if (otherCpu && !memSegment.length) return undefined;
      const mem = new Uint8Array(0x1_0000);
      for (let j = 0; j < memSegment.length; j++) {
        mem[(addr + j) & 0xffff] = memSegment[j];
      }
      return mem;
    };

    // --- A Copper breakpoint's "instruction" is the Copper word at its index, from the live RAM
    let copperRam: Uint8Array | undefined;
    if (bpState.breakpoints.some((bp) => isCopperBreakpoint(bp))) {
      try {
        copperRam = (await emuApi.getCopperState())?.ram;
      } catch {
        copperRam = undefined;
      }
    }

    // --- Disassemble memory data, pairing each instruction with the breakpoint it belongs to
    const rows: BreakpointRowModel[] = [];
    for (const [bpIndex, bpInfo] of bpState.breakpoints.entries()) {
      let instruction = "";
      if (isCopperBreakpoint(bpInfo) && copperRam) {
        const index = bpInfo.copperIndex! & 0x3ff;
        instruction = formatCopperInstruction(decodeCopperWord(index, copperWordAt(copperRam, index)));
      }
      const bpAddr = getBpAddress(bpInfo);
      const mem = bpInfo.address !== undefined ? memorySample(bpIndex, bpAddr, !!bpInfo.cpuIndex) : undefined;
      if (mem) {
        const disass = createDisassembler(
          cpuKindOf(machineId),
          [new MemorySection(bpAddr, bpAddr, MemorySectionType.Disassemble)],
          mem,
          undefined,
          {
            noLabelPrefix: false
          }
        );
        const output = await disass.disassemble(bpAddr, bpAddr);
        instruction = output.outputItems?.[0]?.instruction ?? "???";
      }
      rows.push({ ...bpInfo, instruction });
    }

    // --- One update, so the rows and their instructions land together
    setBps(rows);
  };

  // --- Whenever machine state changes or breakpoints change, refresh the list. The machine state
  // --- also changes while a machine is rebuilt, when the emulator has no machine to ask for a moment
  useEffect(() => {
    refreshBreakpoints().catch(reportRefreshError);
  }, [machineState, bpsVersion, hitsVersion]);

  // --- Obtain available partition labels for the current machine type
  useEffect(() => {
    (async function () {
      const labels = await emuApi.getPartitionLabels();
      setPartitionLabels(labels);
    })();
  }, [machineId]);

  // --- Take care of refreshing the screen
  useEmuStateListener(emuApi, async () => {
    await refreshBreakpoints();
  });

  const editBreakpoint = async (initial?: BreakpointInfo) => {
    if (await openBreakpointDialog(initial)) await refreshBreakpoints();
  };

  const removeBreakpoint = async (bp: BreakpointInfo) => {
    await emuApi.removeBreakpoint(bp);
    await refreshBreakpoints();
  };

  const toggleBreakpoint = async (bp: BreakpointInfo) => {
    await emuApi.enableBreakpoint(bp, !!bp.disabled);
    await refreshBreakpoints();
  };

  /** "Remove After It Stops" / "Keep After It Stops" (G1.6): the same key, a different owner. */
  const toggleOneShot = async (bp: BreakpointInfo) => {
    await emuApi.setBreakpoint(bp.oneShot ? asRegular(bp) : asOneShot(withoutBreakpointRuntimeState(bp)));
    if (bp.disabled) await emuApi.enableBreakpoint(bp, false);
    await refreshBreakpoints();
  };

  const resetHits = async (bp?: BreakpointInfo) => {
    await emuApi.resetBreakpointHits(bp);
    await refreshBreakpoints();
  };

  const removeAllBreakpoints = async () => {
    // --- This keeps `bp-ea`'s semantics: it erases every breakpoint, source-bound ones included.
    // --- That is the one place the panel does something the dialog's binary-only scope would not
    // --- predict, so the question names the source count rather than asking a bare "Are you sure?".
    const sourceCount = bps.filter((bp) => !isAuthorableBreakpoint(bp)).length;
    const confirmed = await confirmPort.confirm({
      title: t("panels.side.breakpoints.removeAll.title"),
      lines: [
        t("panels.side.breakpoints.removeAll.question", { count: bps.length }),
        ...(sourceCount ? [t("panels.side.breakpoints.removeAll.includesSource", { count: sourceCount })] : []),
        t("panels.side.breakpoints.removeAll.cannotUndo")
      ],
      confirmLabel: t("panels.side.breakpoints.removeAll.confirm"),
      cancelLabel: t("common.button.cancel"),
      danger: true
    });
    if (!confirmed) return;
    await emuApi.eraseAllBreakpoints();
    await refreshBreakpoints();
  };

  /**
   * Switch one log group (`dev/plans/LOGPOINTS_PLAN.md` §4.5): the DeZog model keeps a list of the
   * groups that log, so switching one off lists the rest, and switching the last one on drops the
   * list again. Persisted with the project; the emulator reads it from the shared store.
   */
  const toggleLogGroup = (group: string, on: boolean) => {
    const known = [
      ...new Set(bps.filter((bp) => isLogpoint(bp)).map((bp) => logGroupOfRow(bp)))
    ];
    const state: LogpointGroupState = logGroupState ?? { enabled: true };
    const current = !state.enabled ? [] : (state.groups ?? known);
    const next = on ? [...new Set([...current, group])] : current.filter((g) => g !== group);
    dispatch(
      setLogpointGroupsAction(
        known.every((g) => next.includes(g)) ? { enabled: true } : { enabled: true, groups: next }
      )
    );
    void mainApi.saveProject();
  };

  const showRowMenu = (bp: BreakpointInfo, e: ReactMouseEvent) => {
    e.preventDefault();
    if (isAnnotationBreakpoint(bp)) {
      // --- A DeZog comment's breakpoint - LOGPOINT, ASSERTION or WPMEM alike (Q6): Enable/Disable,
      // --- Go to Comment, Show in Disassembly; no Remove (S3)
      setCommentMenuTarget(bp);
      commentMenuApi.show(e);
      return;
    }
    setMenuTarget(bp);
    menuApi.show(e);
  };

  /** Every definition the comment of `bp` made (each expansion, both halves of `rw`). */
  const sameComment = (bp: BreakpointInfo) =>
    bps.filter(
      (b) => b.annotationKind === bp.annotationKind && b.resource === bp.resource && b.line === bp.line
    );

  /** Switch a comment kind on or off for the project (S6), as `as-en`/`wp-en` do. */
  const setCommentSwitch = (kind: "assertion" | "wpmem", on: boolean) => {
    void ideCommandsService.executeCommand(`${kind === "assertion" ? "as-en" : "wp-en"}${on ? "" : " -d"}`);
  };

  const runFromMenu = (action: () => Promise<void>) => () => {
    menuApi.conceal();
    void action();
  };


  /*
   * The rows the list actually renders: always sorted, with headers when grouping is on.
   *
   * Sorting matters even ungrouped. Before this the panel rendered `breakpointDefs` insertion
   * order, so the list reshuffled every time a breakpoint was added or removed.
   */
  const listItems = useMemo(
    () => [
      ...groupBreakpoints(bps, partitionLabels, grouped !== false),
      ...logpointSections(bps, logGroupState, commentSwitches)
    ],
    [bps, partitionLabels, grouped, logGroupState, commentSwitches]
  );

  /*
   * A Watch row's watchpoint mark asks for its breakpoint (W4): scroll to the row and mark it for
   * a moment. Read through a ref, so the subscription is made once.
   */
  const listItemsRef = useRef(listItems);
  listItemsRef.current = listItems;
  useEffect(
    () =>
      onBreakpointReveal((key) => {
        const index = listItemsRef.current.findIndex(
          (item) => item.kind === "row" && safeStorageKey(item.bp) === key
        );
        if (index < 0) return;
        listApi.current?.scrollToIndex(index, { align: "center" });
        setRevealedKey(key);
        setTimeout(() => setRevealedKey((current) => (current === key ? undefined : current)), 2000);
      }),
    []
  );

  /**
   * "Add to Watch" (W5): a memory breakpoint whose address a build symbol starts at, and whose
   * bytes no watch shows yet. No watch by address only (Q4).
   */
  const addToWatchSpec = (bp: BreakpointInfo | undefined): string | undefined => {
    if (!bp || !(bp.memoryRead || bp.memoryWrite)) return undefined;
    const start = bp.address ?? bp.resolvedAddress;
    if (start === undefined) return undefined;
    if (watchCoversAddress(start, watchExpressions ?? [], buildSymbols)) return undefined;
    const symbol = bp.watchSymbol ?? symbolAtAddress(start, buildSymbols);
    return symbol ? watchSpecForRange(symbol, bp.length ?? 1) : undefined;
  };

  return (
    <div className={styles.breakpointsPanel}>
      <div className={styles.toolbar}>
        <IconButton
          iconName="plus"
          title={t("panels.side.breakpoints.toolbar.add")}
          iconSize={16}
          buttonWidth={22}
          buttonHeight={22}
          fill="--color-command-icon"
          clicked={() => void editBreakpoint()}
        />
        <IconButton
          iconName="list-tree"
          title={t(grouped !== false ? "panels.side.breakpoints.toolbar.ungroup" : "panels.side.breakpoints.toolbar.group")}
          iconSize={16}
          buttonWidth={22}
          buttonHeight={22}
          selected={grouped !== false}
          fill="--color-command-icon"
          clicked={() =>
            void mainApi.setGlobalSettingsValue(SETTING_IDE_BP_GROUP_BY_KIND, grouped === false)
          }
        />
        <IconButton
          iconName="clear-all"
          title={t("panels.side.breakpoints.toolbar.removeAll")}
          iconSize={16}
          buttonWidth={22}
          buttonHeight={22}
          enable={bps.length > 0}
          fill="--color-command-icon"
          clicked={() => void removeAllBreakpoints()}
        />
      </div>
      <ContextMenu state={menuState} onClickOutside={() => menuApi.conceal()}>
        {/*
          * Every row: a source-bound breakpoint opens the dialog in source mode, which edits its
          * condition and hit rule while the editor keeps owning where it is (§4.4.2).
          */}
        <ContextMenuItem
          text={t("panels.side.breakpoints.menu.edit")}
          iconName="pencil"
          clicked={runFromMenu(() => editBreakpoint(menuTarget))}
        />
        {menuTarget && !isLogpoint(menuTarget) && !menuTarget.runTo && (
          <ContextMenuItem
            text={t(menuTarget.oneShot ? "panels.side.breakpoints.menu.keepAfterStop" : "panels.side.breakpoints.menu.removeAfterStop")}
            trailing={menuTarget.oneShot ? undefined : ONE_SHOT_GESTURE}
            clicked={runFromMenu(() => toggleOneShot(menuTarget))}
          />
        )}
        <ContextMenuItem
          text={t(menuTarget?.disabled ? "panels.side.breakpoints.menu.enable" : "panels.side.breakpoints.menu.disable")}
          clicked={runFromMenu(() => toggleBreakpoint(menuTarget))}
        />
        <ContextMenuItem
          text={t("panels.side.breakpoints.menu.remove")}
          dangerous
          clicked={runFromMenu(() => removeBreakpoint(menuTarget))}
        />
        {addToWatchSpec(menuTarget) && (
          <ContextMenuItem
            text={t("panels.side.breakpoints.menu.addToWatch")}
            clicked={runFromMenu(async () => {
              await ideCommandsService.executeCommand(`w-add ${addToWatchSpec(menuTarget)}`);
            })}
          />
        )}
        <ContextMenuSeparator />
        <ContextMenuItem
          text={t("panels.side.breakpoints.menu.resetHits")}
          clicked={runFromMenu(() => resetHits(menuTarget))}
        />
        <ContextMenuItem
          text={t("panels.side.breakpoints.menu.resetAllHits")}
          clicked={runFromMenu(() => resetHits())}
        />
        <ContextMenuSeparator />
        <ContextMenuItem
          text={t("panels.side.breakpoints.menu.removeAll")}
          dangerous
          clicked={runFromMenu(removeAllBreakpoints)}
        />
      </ContextMenu>
      <ContextMenu state={commentMenuState} onClickOutside={() => commentMenuApi.conceal()}>
        {commentMenuTarget && (
          <>
            <ContextMenuItem
              text={
                sameComment(commentMenuTarget).every((b) => b.disabled)
                  ? t("panels.side.breakpoints.menu.enableComment", { kind: commentKindOf(commentMenuTarget) })
                  : t("panels.side.breakpoints.menu.disableComment", { kind: commentKindOf(commentMenuTarget) })
              }
              clicked={() => {
                commentMenuApi.conceal();
                const all = sameComment(commentMenuTarget);
                void setCommentBreakpointsEnabled(emuApi, all, all.every((b) => b.disabled)).then(
                  refreshBreakpoints
                );
              }}
            />
            {addToWatchSpec(commentMenuTarget) && (
              <ContextMenuItem
                text={t("panels.side.breakpoints.menu.addToWatch")}
                clicked={() => {
                  commentMenuApi.conceal();
                  void ideCommandsService.executeCommand(`w-add ${addToWatchSpec(commentMenuTarget)}`);
                }}
              />
            )}
            <ContextMenuItem
              text={t("panels.side.breakpoints.menu.goToComment")}
              clicked={() => {
                commentMenuApi.conceal();
                void ideCommandsService.executeCommand(
                  `nav "${commentMenuTarget.resource}" ${commentMenuTarget.line} -r breakpoint`
                );
              }}
            />
            {[
              ...new Set(
                sameComment(commentMenuTarget)
                  .filter((b) => b.exec)
                  .map((b) => b.address)
                  .filter((a): a is number => a !== undefined)
              )
            ].map((address, _i, all) => (
              <ContextMenuItem
                key={address}
                text={
                  all.length > 1
                    ? t("panels.side.breakpoints.menu.showInDisassemblyAt", { address: `$${toHexa4(address)}` })
                    : t("panels.side.breakpoints.menu.showInDisassembly")
                }
                clicked={() => {
                  commentMenuApi.conceal();
                  void ideCommandsService.executeCommand(`show-disass $${toHexa4(address)}`);
                }}
              />
            ))}
          </>
        )}
      </ContextMenu>
      {/*
        * The empty test runs on the breakpoints, not on the flattened items: a list of six headers
        * and no rows would otherwise count as a populated panel.
        */}
      {listItems.length === 0 && <EmptyState message={t("panels.side.breakpoints.empty")} />}
      {listItems.length > 0 && (
        <VirtualizedList
          items={listItems}
          apiLoaded={(api) => (listApi.current = api)}
          renderItem={(idx) => {
            try {
              const item = listItems[idx];
              if (item.kind === "sectionHeader" && (item.section === "assertions" || item.section === "wpmem")) {
                // --- The ASSERTION / WPMEM comment switch lives on the header row (S6)
                const assertions = item.section === "assertions";
                return (
                  <SectionHeader>
                    <div style={{ zoom: 0.8 }}>
                      <Checkbox
                        key={`${item.section}-${item.on}`}
                        initialValue={item.on !== false}
                        right={true}
                        onChange={(on) => setCommentSwitch(assertions ? "assertion" : "wpmem", on)}
                      />
                    </div>
                    <Icon
                      iconName={assertions ? "bp-assertion" : "bp-mem-write"}
                      fill="--color-breakpoint-type"
                      width={16}
                      height={16}
                    />
                    <span>{t(assertions ? "panels.side.breakpoints.section.assertions" : "panels.side.breakpoints.section.wpmem")}</span>
                    <span>{item.on === false ? t("panels.side.breakpoints.section.off") : item.count}</span>
                  </SectionHeader>
                );
              }
              if (item.kind === "sectionHeader") {
                return (
                  <SectionHeader>
                    <Icon
                      iconName={item.section === "comments" ? "bp-logpoint-comment" : "bp-logpoint"}
                      fill="--color-breakpoint-type"
                      width={16}
                      height={16}
                    />
                    <span>
                      {t(item.section === "comments" ? "panels.side.breakpoints.section.logpointComments" : "panels.side.breakpoints.section.logGroups")}
                    </span>
                    <span>{item.count}</span>
                  </SectionHeader>
                );
              }
              if (item.kind === "logGroup") {
                return (
                  <DataRow hoverable>
                    <div style={{ zoom: 0.8 }}>
                      <Checkbox
                        key={`${item.group}-${item.on}`}
                        initialValue={item.on}
                        right={true}
                        onChange={(on) => toggleLogGroup(item.group, on)}
                      />
                    </div>
                    <Label text={`[${item.group}]`} className={styles.logGroupLabel} />
                    <Secondary
                      text={t(item.on ? "panels.side.breakpoints.logGroupCount" : "panels.side.breakpoints.logGroupCountOff", { count: item.count })}
                      width="auto"
                    />
                  </DataRow>
                );
              }
              if (item.kind === "header") {
                /*
                 * A heading *within* panel content, so `SectionHeader` - `PanelHeader` is a panel's
                 * own chrome and stacking a second strip of it under the first reads as two titles.
                 * It binds no gestures: a header is not a breakpoint and has nothing to remove.
                 */
                return (
                  <SectionHeader>
                    <Icon
                      iconName={BREAKPOINT_GROUP_ICONS[item.group]}
                      fill="--color-breakpoint-type"
                      width={16}
                      height={16}
                    />
                    <span>{BREAKPOINT_GROUP_TITLES[item.group]}</span>
                    <span>{item.count}</span>
                  </SectionHeader>
                );
              }
              const bp = item.bp;
              // --- The address *spec*, not the display key: the key ends in `:R`/`:W` for a
              // --- watchpoint, and `BreakpointIndicator` builds `bp-*` commands from this string,
              // --- which take the kind as an option instead. This panel cleared the kind flags
              // --- inline to get the same result; `getBreakpointAddressSpec` is that, named, so
              // --- the disassembly gutter could stop getting it wrong.
              const comment = isAnnotationBreakpoint(bp);
              const addrKey = comment
                ? `${(bp.resource ?? "").split("/").pop()}:${bp.line}`
                : getBreakpointAddressSpec(bp, partitionLabels);
              const addr = bp.address;
              const disabled = bp.disabled ?? false;
              let isCurrent = false;
              if (bp.exec) {
                isCurrent =
                  (machineState === MachineControllerState.Running ||
                    machineState === MachineControllerState.Paused) &&
                  (pcValue.current === addr || pcValue.current === bp.resolvedAddress);
              } else if (machineState === MachineControllerState.Paused) {
                if (bp.memoryRead) {
                  isCurrent = lastCpuState?.lastMemoryReads?.includes(addr) ?? false;
                } else if (bp.memoryWrite) {
                  isCurrent = lastCpuState?.lastMemoryWrites?.includes(addr) ?? false;
                } else if (bp.ioRead) {
                  isCurrent = isZ80CpuState(lastCpuState) && lastCpuState.lastIoReadPort === addr;
                } else if (bp.ioWrite) {
                  isCurrent = isZ80CpuState(lastCpuState) && lastCpuState.lastIoWritePort === addr;
                } else if (isNextRegBreakpoint(bp)) {
                  // --- This shape has no address, so it is "current" when the write the machine
                  // --- stopped on was to its register.
                  isCurrent = nextRegWriteOf(lastCpuState)?.reg === bp.nextReg;
                } else if (isCopperBreakpoint(bp)) {
                  isCurrent = copperHitOf(lastCpuState)?.index === bp.copperIndex;
                } else if (isSpriteBreakpoint(bp)) {
                  isCurrent = spriteWriteOf(lastCpuState)?.sprite === bp.spriteIndex;
                } else if (isInterruptStop(bp)) {
                  isCurrent = isInterruptStopCurrent(bp, lastCpuState);
                } else if (isDmaStop(bp)) {
                  isCurrent = isDmaStopCurrent(bp, lastCpuState);
                } else if (isPaletteStop(bp)) {
                  isCurrent = isPaletteStopCurrent(bp, lastCpuState);
                }
              }

              const isWatchpoint = !!(bp.memoryRead || bp.memoryWrite || bp.ioRead || bp.ioWrite);
              const instruction =
                bp.instruction ||
                (isCopperBreakpoint(bp) || isSpriteBreakpoint(bp) || isInterruptStop(bp) || isDmaStop(bp) || isPaletteStop(bp)
                  ? ""
                  : "???");

              return (
                <BreakpointRow
                  tooltip={breakpointTooltip(
                    t,
                    bp,
                    addrKey,
                    instruction,
                    isWatchpoint,
                    nextRegWriteOf(lastCpuState),
                    partitionLabels,
                    copperHitOf(lastCpuState),
                    spriteWriteOf(lastCpuState),
                    paletteWriteOf(lastCpuState)
                  )}
                  onContextMenu={(e) => showRowMenu(bp, e)}
                  revealed={revealedKey !== undefined && safeStorageKey(bp) === revealedKey}
                  onDoubleClick={() =>
                    comment
                      ? void ideCommandsService.executeCommand(
                          `nav "${bp.resource}" ${bp.line} -r breakpoint`
                        )
                      : void editBreakpoint(bp)
                  }
                >
                  <BreakpointIndicator
                    partition={
                      bp?.partition !== undefined ? partitionLabels[bp.partition] ?? "?" : undefined
                    }
                    address={addr ?? addrKey}
                    resolvedAddress={bp.resolvedAddress}
                    current={isCurrent}
                    hasBreakpoint={true}
                    disabled={disabled}
                    nextReg={bp.nextReg}
                    copper={isCopperBreakpoint(bp)}
                    sprite={isSpriteBreakpoint(bp)}
                    palette={isPaletteStop(bp)}
                    /*
                     * Told rather than inferred from the type of `address`. Every shape the panel
                     * lists is armed except an unresolved source breakpoint, which is the one the
                     * amber colour is for - and before this, a bank-relative or NextReg row wore
                     * that colour while being perfectly able to fire.
                     */
                    armed={bp.resource === undefined || comment}
                    memoryRead={bp.memoryRead}
                    memoryWrite={bp.memoryWrite}
                    ioRead={bp.ioRead}
                    ioWrite={bp.ioWrite}
                    ioMask={bp.ioMask}
                    showType
                    noTooltip
                    conditional={isConditionalBreakpoint(bp)}
                    inactive={isInactiveBreakpoint(bp)}
                    glyph={breakpointGlyphOf(bp)}
                    oneShot={bp.oneShot}
                    length={bp.length}
                  />
                  {/*
                    * The breakpoint's own address is the headline and takes the primary accent (see
                    * `.bpLabel`); the *resolved* address is the supporting one and takes the
                    * secondary (`--color-state-value-alt`). The disassembled instruction takes the
                    * disassembly colour set (`InstructionText`), as every listing shows it.
                    */}
                  {bp.resolvedAddress !== undefined && (
                    <Value
                      text={`$${toHexa4(bp.resolvedAddress)}`}
                      width={RESOLVED_WIDTH}
                      className={classnames(styles.bpCell, regStyles.stateValueAlt)}
                    />
                  )}
                  <BreakpointAddressLabel addrKey={addrKey} breakpoint={bp} />
                  {/* A one-shot (O6) and a run-to target say so: both are gone after the stop */}
                  {(bp.oneShot || bp.runTo) && (
                    <Secondary
                      text={bp.runTo ? "run-to" : "once"}
                      width="auto"
                      className={styles.onceTag}
                    />
                  )}
                  {comment && bp.address !== undefined && (
                    <Value
                      text={
                        bp.length && bp.length > 1
                          ? `$${toHexa4(bp.address)}+${bp.length}`
                          : `$${toHexa4(bp.address)}`
                      }
                      width="auto"
                      className={classnames(styles.bpCell, regStyles.stateValueAlt)}
                    />
                  )}
                  {/* The comment's own DeZog text; the tooltip has the Klive reading (S4) */}
                  {bp.annotationKind && (
                    <Secondary
                      text={`${bp.annotationKind}${bp.annotationKind === "WPMEM" ? (bp.memoryRead ? " r" : " w") : ""} ${bp.annotationText ?? ""}`.trim()}
                      width="auto"
                      className={classnames(styles.conditionCell, {
                        [styles.conditionInactive]: !!bp.conditionInactive,
                        [styles.conditionError]: !!bp.conditionError
                      })}
                    />
                  )}
                  {bp.exec && !comment && (
                    <Value text={instruction} width="auto" className={styles.bpCell}>
                      <InstructionText text={instruction} />
                    </Value>
                  )}
                  {isNextRegBreakpoint(bp) &&
                    (() => {
                      const hit =
                        machineState === MachineControllerState.Paused &&
                        nextRegWriteOf(lastCpuState)?.reg === bp.nextReg
                          ? nextRegWriteOf(lastCpuState)
                          : undefined;
                      /*
                       * Order matters here, and it is not the order the cells were written in.
                       *
                       * While the breakpoint is merely listed, the register's documented name is
                       * the useful thing. The moment it *fires*, the useful thing is where the
                       * write came from - and on `$02` it is the only chance to see it, because
                       * resuming carries out the reset and takes the address and the paging with
                       * it. So the live facts come first and the name last, which is what makes
                       * the name the cell that truncates in a narrow sidebar rather than the
                       * address.
                       */
                      return (
                        <>
                          {hit && (
                            <>
                              {/*
                                * The pair that makes the stop readable as "before", and the site
                                * that says who did it. Both take the *secondary* accent, as every
                                * supporting value beside a headline in this panel does.
                                */}
                              <Value
                                text={`$${toHexa2(hit.oldValue)} \u2192 $${toHexa2(hit.newValue)}`}
                                width="auto"
                                className={classnames(styles.bpCell, regStyles.stateValueAlt)}
                              />
                              <Value
                                text={
                                  `${hit.origin === "copper" ? "copper, PC " : "@"}` +
                                  `$${toHexa4(hit.pc)}` +
                                  (hit.partition === undefined
                                    ? ""
                                    : ` ${partitionLabels?.[hit.partition] ?? hit.partition}`)
                                }
                                width="auto"
                                className={classnames(styles.bpCell, regStyles.stateValueAlt)}
                              />
                            </>
                          )}
                          <Secondary text={nextRegName(t, bp.nextReg)} width="auto" />
                        </>
                      );
                    })()}
                  {isCopperBreakpoint(bp) && (
                    <>
                      {machineState === MachineControllerState.Paused &&
                        copperHitOf(lastCpuState)?.index === bp.copperIndex && (
                          <Value
                            text={`line ${copperHitOf(lastCpuState)!.line} · hc ${copperHitOf(lastCpuState)!.hc}`}
                            width="auto"
                            className={classnames(styles.bpCell, regStyles.stateValueAlt)}
                          />
                        )}
                      {instruction && (
                        <Value text={instruction} width="auto" className={styles.bpCell}>
                          <InstructionText text={instruction} />
                        </Value>
                      )}
                    </>
                  )}
                  {isDmaStop(bp) &&
                    machineState === MachineControllerState.Paused &&
                    isDmaStopCurrent(bp, lastCpuState) &&
                    (() => {
                      const hit = dmaStopOfState(lastCpuState)!;
                      return (
                        <Value
                          text={
                            `@ $${toHexa4(hit.pc)}` +
                            (hit.partition === undefined ? "" : ` ${partitionLabels?.[hit.partition] ?? hit.partition}`)
                          }
                          width="auto"
                          className={classnames(styles.bpCell, regStyles.stateValueAlt)}
                        />
                      );
                    })()}
                  {isPaletteStop(bp) &&
                    machineState === MachineControllerState.Paused &&
                    isPaletteStopCurrent(bp, lastCpuState) &&
                    (() => {
                      const hit = paletteWriteOf(lastCpuState)!;
                      return (
                        <>
                          {/* The sprite row's treatment: what changed, then where the CPU was */}
                          <Value
                            text={
                              hit.kind === "live"
                                ? `${PALETTE_DEVICE_NAMES[hit.slot & 0x03]} \u2192 ${hit.newValue + 1}`
                                : `$${toHexa2(hit.index)} $${toHexa3(hit.oldValue)} \u2192 $${toHexa3(hit.newValue)}`
                            }
                            width="auto"
                            className={classnames(styles.bpCell, regStyles.stateValueAlt)}
                          />
                          <Value
                            text={
                              `${hit.origin === "copper" ? "copper, PC " : hit.origin === "dma" ? "DMA, PC " : "@ "}` +
                              `$${toHexa4(hit.pc)}` +
                              (hit.partition === undefined ? "" : ` ${partitionLabels?.[hit.partition] ?? hit.partition}`)
                            }
                            width="auto"
                            className={classnames(styles.bpCell, regStyles.stateValueAlt)}
                          />
                        </>
                      );
                    })()}
                  {isInterruptStop(bp) &&
                    machineState === MachineControllerState.Paused &&
                    isInterruptStopCurrent(bp, lastCpuState) &&
                    (() => {
                      const hit = interruptStopOfState(lastCpuState)!;
                      return (
                        <Value
                          text={
                            `@ $${toHexa4(hit.pc)}` +
                            (hit.partition === undefined ? "" : ` ${partitionLabels?.[hit.partition] ?? hit.partition}`)
                          }
                          width="auto"
                          className={classnames(styles.bpCell, regStyles.stateValueAlt)}
                        />
                      );
                    })()}
                  {isSpriteBreakpoint(bp) &&
                    (() => {
                      const hit =
                        machineState === MachineControllerState.Paused &&
                        spriteWriteOf(lastCpuState)?.sprite === bp.spriteIndex
                          ? spriteWriteOf(lastCpuState)
                          : undefined;
                      return (
                        <>
                          {hit && (
                            <>
                              {/* The NextReg row's treatment: the before/after pair, then the writer */}
                              <Value
                                text={`attr ${hit.attribute} $${toHexa2(hit.oldValue)} \u2192 $${toHexa2(hit.newValue)}`}
                                width="auto"
                                className={classnames(styles.bpCell, regStyles.stateValueAlt)}
                              />
                              <Value
                                text={
                                  `${hit.origin === "port" || hit.origin === "nextreg" ? "@" : `${hit.origin === "dma" ? "DMA" : "copper"}, PC `}` +
                                  `$${toHexa4(hit.pc)}` +
                                  (hit.partition === undefined
                                    ? ""
                                    : ` ${partitionLabels?.[hit.partition] ?? hit.partition}`)
                                }
                                width="auto"
                                className={classnames(styles.bpCell, regStyles.stateValueAlt)}
                              />
                            </>
                          )}
                          <Secondary text={spriteAttrText(t, bp)} width="auto" />
                        </>
                      );
                    })()}
                  {isWatchpoint && machineState === MachineControllerState.Paused && (
                    <>
                      <Secondary
                        text={`$${toHexa4(lastCpuState?.opStartAddress ?? -1)}:`}
                        width={OP_ADDR_WIDTH}
                        className={regStyles.stateValueAlt}
                      />
                      <Value text={instruction} width="auto" className={styles.bpCell}>
                        <InstructionText text={instruction} />
                      </Value>
                    </>
                  )}
                  <BreakpointFilterCells bp={bp} />
                </BreakpointRow>
              );
            } catch (e) {
              return <div key={idx} />;
            }
          }}
        />
      )}
    </div>
  );
};

/**
 * A row's filters (§4.9): the live count, the hit rule, and the condition - last, so it is the cell
 * that truncates in a narrow sidebar; the tooltip has it in full. An inactive condition is muted, a
 * condition the emulator could not arm takes the error colour.
 */
const BreakpointFilterCells = ({ bp }: { bp: BreakpointInfo }) => {
  const hitSpec = formatHitSpec(bp);
  const condition = bp.condition?.trim();
  const logMessage = isLogpoint(bp) ? bp.logMessage : undefined;
  if (!hitSpec && !condition && !logMessage) return null;
  return (
    <>
      {bp.currentHits !== undefined && (
        <Value
          text={`${bp.currentHits}\u00d7`}
          width="auto"
          className={classnames(styles.bpCell, regStyles.stateValueAlt)}
        />
      )}
      {hitSpec && <Secondary text={`hit ${hitSpec}`} width="auto" />}
      {/*
        * A logpoint's template, before the condition and like it the cell that truncates; a
        * template that did not compile takes the error colour, an inactive one is muted.
        */}
      {logMessage && (
        <Secondary
          text={`log ${logMessage}`}
          width="auto"
          className={classnames(styles.conditionCell, styles.logMessageCell, {
            [styles.conditionInactive]: !!bp.conditionInactive,
            [styles.conditionError]: !!bp.logError
          })}
        />
      )}
      {condition && (
        <Secondary
          text={`if ${condition}`}
          width="auto"
          className={classnames(styles.conditionCell, {
            [styles.conditionInactive]: !!bp.conditionInactive,
            [styles.conditionError]: !!bp.conditionError
          })}
        />
      )}
    </>
  );
};

type BreakpointAddressLabelProps = {
  addrKey: string;
  breakpoint: BreakpointInfo;
};

const BreakpointAddressLabel = ({ addrKey, breakpoint }: BreakpointAddressLabelProps) => {
  const { ideCommandsService } = useAppServices();
  const navigable = breakpoint.resource !== undefined && breakpoint.line !== undefined;

  return (
    <span
      className={classnames({ [styles.navigable]: navigable })}
      onClick={async () => {
        // --- Only a source-backed breakpoint has somewhere to go. Without this guard a click on an
        // --- address-only breakpoint still ran `nav "undefined" undefined`, and the cursor never
        // --- suggested it was clickable in the first place.
        if (!navigable) return;
        const command = `nav "${breakpoint.resource}" ${breakpoint.line} -r breakpoint`;
        await ideCommandsService.executeCommand(command);
      }}
    >
      {/*
        * No tooltip of its own any more: the row carries one, and it names this navigation hint. A
        * second tooltip nested inside the row's would try to show at the same time.
        */}
      <Label text={addrKey} className={styles.bpLabel} />
    </span>
  );
};

/** A logpoint row's group, as the switch rows name it. */
function logGroupOfRow(bp: BreakpointInfo): string {
  return logGroupOf(bp.logMessage);
}

/** A breakpoint's storage key, or `undefined` for one that has none. */
function safeStorageKey(bp: BreakpointInfo): string | undefined {
  try {
    return getBreakpointStorageKey(bp);
  } catch {
    return undefined;
  }
}
