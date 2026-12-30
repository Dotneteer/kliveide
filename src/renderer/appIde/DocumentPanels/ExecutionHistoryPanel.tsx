import { InstructionText, disassemblyText } from "@renderer/controls/data/DisassemblyText";
import { cpuKindOf } from "@renderer/appIde/disassemblers/createDisassembler";
import { useAddressSymbols } from "@renderer/appIde/annotations/useAddressSymbols";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { formatReverseSeconds } from "@common/history/reverseDebugText";
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent } from "react";
import classnames from "classnames";

import { MachineControllerState } from "@abstractions/MachineControllerState";
import type { KliveCompilerOutput } from "@abstractions/CompilerInfo";
import { MEMORY_PANEL_ID } from "@common/state/common-ids";
import { MF_EXEC_HISTORY } from "@common/machines/constants";
import { machineRegistry } from "@common/machines/machine-registry";
import type { M6502CpuState, Z80CpuState } from "@common/messaging/EmuApi";
import { historyContextDecoder } from "@common/history/contexts";
import {
  decodeHistoryPage,
  HistoryKind,
  type HistoryRecord,
  type HistoryRegisters
} from "@common/history/historyRecord";
import { classifyFlow, type FlowKind } from "@common/history/flowKind";
import { formatM6502RegisterDiff, formatRegisterDiff, registerDiff } from "@common/history/registerDiff";
import { historyRowCells, isSeparatorRecord } from "@common/history/historyRow";
import {
  collectTrace,
  defaultTraceOptions,
  exportTrace,
  formatHistoryRow,
  HISTORY_EXPORT_FOLDER,
  historyExportCommandText,
  traceFileFilters,
  VIEWER_TRACE_COLUMNS
} from "@common/history/historyExport";
import { PANE_ID_BUILD } from "@common/integration/constants";
import { serviceSpanText, type HistoryServiceSpan } from "@common/history/serviceSpans";
import { integerSymbolsOf } from "@common/utils/breakpoint-condition/integer-symbols";
import { SmallIconButton } from "@controls/IconButton";
import { LabeledSwitch } from "@controls/LabeledSwitch";
import {
  ContextMenu,
  ContextMenuItem,
  ContextMenuSeparator,
  useContextMenuState
} from "@controls/ContextMenu";
import {
  DataLabel,
  DataRow,
  DataValue,
  EmptyState,
  PanelFilter,
  PanelHeader,
  PanelHeaderGroup,
  PartitionPrefix,
  SectionHeader
} from "@renderer/controls/data";
import { FullPanel } from "@renderer/controls/layout/Panels";
import ScrollViewer from "@renderer/controls/ScrollViewer";
import { VirtualizedList, type VirtualizedListApi } from "@renderer/controls/VirtualizedList";
import { useEmuApi } from "@renderer/core/EmuApi";
import { useMainApi } from "@renderer/core/MainApi";
import { useSelector } from "@renderer/core/RendererProvider";
import { useAppServices } from "@renderer/appIde/services/AppServicesProvider";
import { useDocumentHubService } from "@renderer/appIde/services/DocumentServiceProvider";
import { revealWhenMounted } from "@renderer/appIde/navigation/addressNavigationAdapters";
import { locateSource } from "@renderer/appIde/utils/source-location";
import type { DocumentProps } from "@renderer/features/documents/DocumentsContainer";
import {
  HistoryDisassemblyCache,
} from "@renderer/features/history/historyDisassembly";
import {
  createTraceResolvers,
  historyCpuStateOf,
  type HistoryCpuState
} from "@renderer/features/history/historyTrace";
import {
  foldedHistoryRows,
  historyCountText,
  historyEmptyMessage,
  historyRecordAt,
  historyRowMatches,
  historyRowOf,
  historySequenceAt,
  historyStepOf,
  initialHistoryViewState,
  missingHistoryPages,
  parseHistoryFilter,
  readFoldPreference,
  reduceHistoryView,
  writeFoldPreference
} from "@renderer/features/history/historyViewModel";
import { useEmuStateListener } from "../useStateRefresh";
import styles from "./ExecutionHistoryPanel.module.scss";
import { useT } from "@common/i18n/useT";

/**
 * The Execution History document (`$history`, `dev/plans/EXECUTION_HISTORY_VIEWER_PLAN.md` §4.6, G4.1):
 * the last instructions the CPU ran in this debug session, newest at the bottom, with the registers
 * each one changed and the source line it came from. Read-only: it reads the core's ring when the
 * machine stops, by sequence number, a page at a time (§4.6.3).
 */

/** How many records a full-ring read (the filter, "copy rows") asks for at once */
const BULK_READ = 8192;
/** "Copy rows as text" stops here */
const MAX_COPY_ROWS = 10000;

const FLOW_ICONS: Partial<Record<FlowKind, string>> = {
  call: "→",
  rst: "→",
  ret: "←",
  jump: "↷",
  int: "⚡",
  nmi: "⚡",
  halt: "⏸",
  dma: "⇄"
};

const REGISTER_ROWS: [keyof HistoryRegisters, string][] = [
  ["af", "AF"],
  ["bc", "BC"],
  ["de", "DE"],
  ["hl", "HL"],
  ["af_", "AF'"],
  ["bc_", "BC'"],
  ["de_", "DE'"],
  ["hl_", "HL'"],
  ["ix", "IX"],
  ["iy", "IY"],
  ["sp", "SP"],
  ["pc", "PC"],
  ["ir", "IR"],
  ["wz", "WZ"]
];

/** A 6502 record's registers in the detail pane (C64 Phase 7f) */
const M6502_REGISTER_ROWS: ["a" | "x" | "y" | "s" | "p", string][] = [
  ["a", "A"],
  ["x", "X"],
  ["y", "Y"],
  ["s", "S"],
  ["p", "P"]
];

const ExecutionHistoryPanel = (_props: DocumentProps) => {
  const t = useT();
  const emuApi = useEmuApi();
  const mainApi = useMainApi();
  const { ideCommandsService, outputPaneService, projectService } = useAppServices();
  const documentHubService = useDocumentHubService();
  const machineId = useSelector((s) => s.emulatorState?.machineId);
  const machineState = useSelector((s) => s.emulatorState?.machineState);
  const isDebugging = useSelector((s) => s.emulatorState?.isDebugging);
  // --- The history cursor (`dev/plans/LITE_STEP_BACK_PLAN.md` D13): its row is selected and in view
  const historySequence = useSelector((s) => s.emulatorState?.historySequence);
  const compilation = useSelector((s) => s.compilation?.result) as KliveCompilerOutput | undefined;

  const [state, dispatch] = useReducer(reduceHistoryView, initialHistoryViewState);
  const [partitionLabels, setPartitionLabels] = useState<Record<number, string>>({});
  const [live, setLive] = useState<HistoryCpuState>();
  const [disassemblyVersion, setDisassemblyVersion] = useState(0);
  const [filteredSequences, setFilteredSequences] = useState<number[]>();
  // --- Folded interrupt service (EXECUTION_HISTORY_ALL_CORES_PLAN D10): the spans of the last stop,
  // --- the user's choice per machine, and the spans they opened
  const [spans, setSpans] = useState<HistoryServiceSpan[]>([]);
  const [foldService, setFoldService] = useState(() => readFoldPreference(machineId));
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set());
  useEffect(() => {
    setFoldService(readFoldPreference(machineId));
    setExpanded(new Set());
  }, [machineId]);
  const [menuState, menuApi] = useContextMenuState();
  const listApi = useRef<VirtualizedListApi>(null);
  const loading = useRef(new Set<string>());
  const stateRef = useRef(state);
  stateRef.current = state;

  const advancedDebugging = useSelector((s) => s.emulatorState?.advancedDebugging) === true;
  const supported =
    advancedDebugging && !!machineRegistry.find((m) => m.machineId === machineId)?.features?.[MF_EXEC_HISTORY];
  const running = machineState === MachineControllerState.Running;
  const info = state.info;
  const contextDecoder = historyContextDecoder(info?.machineId);

  // --- Disassembly with the current compilation's labels, one cache per compilation (T12)
  const symbols = (compilation as { symbols?: Record<string, unknown> } | undefined)?.symbols;
  // --- Names from the shared resolver: the build's labels, the active annotations, the ROM's
  const { symbols: addressSymbols } = useAddressSymbols(projectService);
  const disassembly = useMemo(
    () =>
      new HistoryDisassemblyCache(
        cpuKindOf(machineId),
        addressSymbols.empty ? undefined : (address) => addressSymbols.labelAt(address, undefined)?.name
      ),
    [machineId, addressSymbols]
  );
  const filter = useMemo(
    () => parseHistoryFilter(state.filter, integerSymbolsOf(symbols)),
    [state.filter, symbols]
  );

  // --- Refresh on every stop (§4.6.3); nothing while the machine runs
  const refresh = useCallback(
    async (controllerState: MachineControllerState) => {
      if (controllerState === MachineControllerState.Running) return;
      const newInfo = await emuApi.getHistoryInfo();
      dispatch({ type: "infoLoaded", info: newInfo });
      setSpans(newInfo?.count ? ((await emuApi.getHistoryServiceSpans()) ?? []) : []);
      if (newInfo?.count) {
        // --- The state after the newest record is the live one, wherever the history cursor is
        const cpu = (await emuApi.getCpuState({ present: true })) as Z80CpuState | M6502CpuState;
        setLive(historyCpuStateOf(cpu));
      }
    },
    [emuApi]
  );
  useEmuStateListener(emuApi, refresh);
  useEffect(() => {
    emuApi
      .getPartitionLabels()
      .then(setPartitionLabels)
      .catch(() => setPartitionLabels({}));
  }, [emuApi, machineId]);

  // --- Load pages by sequence, then disassemble what they hold
  const loadRange = useCallback(
    async (from: number, to: number) => {
      const current = stateRef.current;
      if (!current.info) return;
      const generation = current.info.generation;
      for (const [start, count] of missingHistoryPages(current, from, to)) {
        const key = `${generation}:${start}:${count}`;
        if (loading.current.has(key)) continue;
        loading.current.add(key);
        try {
          const page = await emuApi.getHistoryRecords(start, count);
          if (!page) continue;
          const records = decodeHistoryPage(page);
          dispatch({ type: "pageLoaded", generation, firstSequence: page.firstSequence, records });
          await Promise.all(records.map((r) => disassembly.disassemble(r)));
          setDisassemblyVersion((v) => v + 1);
        } finally {
          loading.current.delete(key);
        }
      }
    },
    [emuApi, disassembly]
  );

  /**
   * Reads a range of records straight from the ring, in bulk, and files them in the cache as it goes:
   * for the whole-ring passes (the filter, "copy rows"), which need the records themselves, not a
   * re-render
   */
  const readRecords = useCallback(
    async (
      from: number,
      to: number,
      isCanceled: () => boolean = () => false
    ): Promise<HistoryRecord[]> => {
      const generation = stateRef.current.info?.generation;
      if (generation === undefined) return [];
      const out: HistoryRecord[] = [];
      for (let start = from; start <= to && !isCanceled(); start += BULK_READ) {
        const page = await emuApi.getHistoryRecords(start, Math.min(BULK_READ, to - start + 1));
        if (!page) break;
        const records = decodeHistoryPage(page);
        dispatch({ type: "pageLoaded", generation, firstSequence: page.firstSequence, records });
        await Promise.all(records.map((r) => disassembly.disassemble(r)));
        out.push(...records);
      }
      setDisassemblyVersion((v) => v + 1);
      return out;
    },
    [emuApi, disassembly]
  );

  // --- The filter reads the whole ring: an address filter needs every PC, a text filter every
  // --- instruction (cached by bytes, so a loop costs one disassembly)
  useEffect(() => {
    if (filter.kind === "none" || !info?.count) {
      setFilteredSequences(undefined);
      return undefined;
    }
    let canceled = false;
    (async () => {
      const records = await readRecords(info.oldestSequence, info.newestSequence, () => canceled);
      if (canceled) return;
      const matches: number[] = [];
      for (const r of records) {
        const text =
          filter.kind === "text"
            ? (disassembly.peek(r)?.text ??
              historyRowCells({ record: r, step: 0, machineId: info.machineId }).instruction)
            : undefined;
        if (historyRowMatches(filter, r, text)) matches.push(r.sequence);
      }
      setFilteredSequences(matches);
    })().catch(() => {});
    return () => {
      canceled = true;
    };
  }, [filter, info, readRecords, disassembly]);

  // --- The rows: every held sequence with interrupt service folded (D10), or the filter's matches
  // --- (a filter shows every match, folded or not)
  useEffect(() => setExpanded(new Set()), [info?.generation]);
  const folded = useMemo(
    () => (foldService && !filteredSequences ? foldedHistoryRows(info, spans, expanded) : undefined),
    [foldService, filteredSequences, info, spans, expanded]
  );
  const spanByFirst = useMemo(() => new Map(spans.map((span) => [span.first, span])), [spans]);
  const rowCount = filteredSequences ? filteredSequences.length : (folded?.count ?? info?.count ?? 0);
  const rowItems = useMemo(() => new Array<number>(rowCount).fill(0), [rowCount]);
  const sequenceOfRow = useCallback(
    (row: number) =>
      filteredSequences
        ? filteredSequences[row]
        : folded
          ? folded.sequenceAt(row)
          : historySequenceAt(state, row),
    [filteredSequences, folded, state]
  );
  const rowOfSequence = useCallback(
    (sequence: number) =>
      filteredSequences
        ? filteredSequences.indexOf(sequence)
        : folded
          ? folded.rowOf(sequence)
          : historyRowOf(state, sequence),
    [filteredSequences, folded, state]
  );
  const toggleSpan = (first: number) =>
    setExpanded((open) => {
      const next = new Set(open);
      if (!next.delete(first)) next.add(first);
      return next;
    });

  // --- Follow the newest record after every stop. The list may mount after this effect (it replaces
  // --- an empty state), so `apiLoaded` scrolls too, and the scroll waits a frame for the layout.
  const scrollToNewest = useCallback(() => {
    if (!stateRef.current.followNewest || rowCount === 0) return;
    requestAnimationFrame(() => listApi.current?.scrollToIndex(rowCount - 1, { align: "end" }));
  }, [rowCount]);
  useEffect(() => {
    scrollToNewest();
  }, [scrollToNewest, state.followNewest, info?.newestSequence]);

  // --- Rows ask for their pages as they come into view
  const pendingLoad = useRef<{ from: number; to: number }>();
  const requestLoad = (sequence: number) => {
    const p = pendingLoad.current;
    pendingLoad.current = p
      ? { from: Math.min(p.from, sequence), to: Math.max(p.to, sequence) }
      : { from: sequence, to: sequence };
    if (!p) {
      queueMicrotask(() => {
        const range = pendingLoad.current;
        pendingLoad.current = undefined;
        // --- One more for the row's "after" state, which is the next record
        if (range) void loadRange(range.from, range.to + 1);
      });
    }
  };

  // --- The state after a record: the next record's, or the live CPU for the newest (D3)
  const afterOf = (record: HistoryRecord): HistoryCpuState | undefined =>
    record.sequence === info?.newestSequence ? live : historyRecordAt(state, record.sequence + 1);

  const partitionOf = (record: HistoryRecord) =>
    contextDecoder?.partitionFor(record.context, record.regs.pc);
  const partitionLabelOf = (record: HistoryRecord) => {
    const p = partitionOf(record);
    return p === undefined ? "" : (partitionLabels[p] ?? "");
  };
  const partitionWidth = Math.max(2, ...Object.values(partitionLabels).map((l) => l.length));
  // --- The label, its colon and four hex digits, with the prefix's gap: the Commodores' "KERNAL" is longer than a bank's "R0"
  const addressWidth = `${Math.max(3, partitionWidth) + 8}ch`;
  const sourceOf = (record: HistoryRecord) =>
    record.kind === HistoryKind.Instruction
      ? locateSource(compilation, record.regs.pc, undefined, {
          partition: partitionOf(record),
          machineId
        })
      : undefined;
  const sourceText = (record: HistoryRecord) => {
    const location = sourceOf(record);
    return location ? `${location.filename.split(/[\\/]/).pop()}:${location.line}` : undefined;
  };
  const rowInput = (record: HistoryRecord) => {
    const instruction = disassembly.peek(record);
    const after = afterOf(record);
    return {
      record,
      step: historyStepOf(state, record.sequence),
      machineId: info?.machineId,
      instruction: instruction?.text,
      length: instruction?.length,
      source: sourceText(record),
      changes:
        after && record.kind === HistoryKind.Instruction
          ? record.m6502 && after.m6502
            ? formatM6502RegisterDiff(record.m6502, after.m6502)
            : formatRegisterDiff(registerDiff(record.regs, after.regs))
          : undefined,
      partitionLabel: partitionLabelOf(record)
    };
  };

  // --- Actions. Selecting a row of a paused machine moves the history cursor there (D13).
  const select = (sequence: number | undefined) => {
    dispatch({ type: "selected", sequence });
    if (sequence !== undefined && machineState === MachineControllerState.Paused && sequence !== historySequence) {
      void emuApi.navigateHistory({ toSequence: sequence }).catch(() => undefined);
    }
  };

  // --- ...and moving the cursor selects its row and scrolls it into view
  useEffect(() => {
    if (historySequence === undefined) return;
    dispatch({ type: "selected", sequence: historySequence });
    if (stateRef.current.followNewest) dispatch({ type: "followChanged", follow: false });
    const row = rowOfSequence(historySequence);
    if (row >= 0) requestAnimationFrame(() => listApi.current?.scrollToIndex(row, { align: "nearest" }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historySequence]);
  const goToSource = async (record: HistoryRecord) => {
    const location = sourceOf(record);
    if (location) {
      await ideCommandsService.executeCommand(
        `nav "${location.filename}" ${location.line} -r breakpoint`
      );
    } else {
      await showInDisassembly(record);
    }
  };
  const showInDisassembly = (record: HistoryRecord) =>
    ideCommandsService.executeCommand(`show-disass $${hex4(record.regs.pc)}`);
  const showInMemory = async (record: HistoryRecord) => {
    const result = await ideCommandsService.executeCommand("show-memory");
    if (!result?.success) return;
    await revealWhenMounted(documentHubService, MEMORY_PANEL_ID, {
      kind: "address",
      address: record.regs.pc,
      segment: null,
      fullView: true,
      viewMode: "memory"
    });
  };
  const setBreakpoint = (record: HistoryRecord) => {
    const p = partitionOf(record);
    const label = p === undefined ? undefined : partitionLabels[p];
    return ideCommandsService.executeCommand(
      `bp-set ${label ? `${label}:` : ""}$${hex4(record.regs.pc)}`
    );
  };
  const copyText = (text: string) => navigator.clipboard?.writeText(text).catch(() => {});
  // --- The viewer's columns through the trace exporter: one formatter (TRACE_EXPORT_PLAN D14)
  const copyRows = async (fromSequence: number) => {
    if (!info) return;
    const to = info.newestSequence;
    const from = Math.max(fromSequence, to - MAX_COPY_ROWS + 1);
    const records = await readRecords(from, to);
    const shown = filteredSequences ? new Set(filteredSequences) : undefined;
    const lines = exportTrace(
      [records],
      {
        machineId: info.machineId,
        newestSequence: to,
        afterLast: live?.regs,
        afterLastM6502: live?.m6502,
        cpu: info.cpu
      },
      [],
      { ...defaultTraceOptions("text"), columns: VIEWER_TRACE_COLUMNS, header: false, repeats: true },
      createTraceResolvers({
        machineId,
        historyMachineId: info.machineId,
        compilation,
        partitionLabels,
        disassembly,
        include: shown ? (r) => shown.has(r.sequence) : undefined
      })
    );
    const { text } = await collectTrace(lines, { format: "text", bom: false });
    await copyText(text.replace(/\n$/, ""));
  };

  // --- Export a trace (`dev/plans/TRACE_EXPORT_PLAN.md` §4.3): the command, with the document's filter
  // --- and fold state, so the file holds what the user sees. A filter shows folded rows anyway.
  const [exporting, setExporting] = useState(false);
  const exportRows = async (fromSequence?: number) => {
    const file = await mainApi.showSaveFileDialog({
      title: t("panels.doc.history.exportTitle"),
      defaultPath: `${machineId ?? "machine"}-trace.txt`,
      filters: traceFileFilters(),
      settingsId: HISTORY_EXPORT_FOLDER
    });
    if (!file) return;
    setExporting(true);
    try {
      const command = historyExportCommandText(file, {
        from: fromSequence,
        filter: state.filter,
        noInterrupts: foldService && !state.filter.trim(),
        overwrite: true
      });
      const result = await ideCommandsService.executeCommand(
        /\.(csv|txt|log|trace)$/i.test(file) ? command : `${command} -format text`,
        outputPaneService.getOutputPaneBuffer(PANE_ID_BUILD)
      );
      if (!result?.success) {
        await mainApi.displayMessageBox(
          "error",
          t("panels.doc.history.exportTitle"),
          result?.finalMessage ?? t("panels.doc.history.exportFailed")
        );
      }
    } finally {
      setExporting(false);
    }
  };

  const selectedRecord =
    state.selected !== undefined ? historyRecordAt(state, state.selected) : undefined;
  const fromMenu = (action: (r: HistoryRecord) => unknown) => () => {
    menuApi.conceal();
    if (selectedRecord) void action(selectedRecord);
  };

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (state.selected === undefined) return;
    const row = rowOfSequence(state.selected);
    if (e.key === "Enter" && selectedRecord) {
      e.preventDefault();
      void goToSource(selectedRecord);
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      const next = Math.max(0, Math.min(rowCount - 1, row + (e.key === "ArrowUp" ? -1 : 1)));
      const sequence = sequenceOfRow(next);
      if (sequence !== undefined) {
        select(sequence);
        listApi.current?.scrollToIndex(next, { align: "nearest" });
      }
    }
  };

  // --- The reverse-debugging timeline's reach (`dev/plans/REVERSE_DEBUGGING_PLAN.md` §4.4)
  const reverseRange = useSelector((s) =>
    s.emulatorState?.reverseDebug?.active ? s.emulatorState.reverseDebug.rangeSeconds : undefined
  );

  // --- Empty states (§4.6.1)
  const empty = historyEmptyMessage({ supported, running, debugging: !!isDebugging, switchedOff: !advancedDebugging }, info);
  /*
   * Groups, not `ToolbarSeparator`s: the header wraps in a narrow pane, and a separator is
   * `height: 100%` of the header, so on a wrapped header each one made its line as tall as the whole
   * header and pushed the controls above the panel and over the list. A group wraps whole and
   * carries its own spacing (`PanelHeaderGroup`).
   */
  const header = (
    <PanelHeader>
      <PanelHeaderGroup>
        <span className={styles.count}>{historyCountText(info)}</span>
      </PanelHeaderGroup>
      <PanelHeaderGroup>
        <span
          className={classnames(styles.recording, { [styles.recordingOn]: info?.enabled })}
          title={t("panels.doc.history.recordingTitle")}
        >
          {t(info?.enabled ? "panels.doc.history.recording" : "panels.doc.history.notRecording")}
        </span>
      </PanelHeaderGroup>
      {reverseRange !== undefined && (
        <PanelHeaderGroup>
          <span
            className={styles.count}
            title={t("panels.doc.history.reverseRangeTitle")}
          >
            {t("panels.doc.history.reverseRange", { range: formatReverseSeconds(reverseRange) })}
          </span>
        </PanelHeaderGroup>
      )}
      <PanelHeaderGroup>
        <LabeledSwitch
          value={state.followNewest}
          label={t("panels.doc.history.followNewest")}
          title={t("panels.doc.history.followNewestTitle")}
          clicked={(follow) => dispatch({ type: "followChanged", follow })}
        />
      </PanelHeaderGroup>
      <PanelHeaderGroup>
        <LabeledSwitch
          value={foldService}
          label={t("panels.doc.history.foldInterrupts")}
          title={t("panels.doc.history.foldInterruptsTitle")}
          clicked={(fold) => {
            setFoldService(fold);
            writeFoldPreference(machineId, fold);
          }}
        />
      </PanelHeaderGroup>
      <PanelHeaderGroup>
        <SmallIconButton
          iconName="clear-all"
          title={t("panels.doc.history.clear")}
          enable={supported && !!info?.count}
          clicked={async () => {
            await ideCommandsService.executeCommand("history-clear");
            await refresh(machineState ?? MachineControllerState.Paused);
          }}
        />
        <SmallIconButton
          iconName="save"
          title={t(running ? "panels.doc.history.exportPause" : "panels.doc.history.export")}
          enable={supported && !running && !exporting && !!info?.count}
          clicked={() => exportRows()}
        />
      </PanelHeaderGroup>
      <PanelHeaderGroup>
        <PanelFilter
          value={state.filter}
          onChange={(value) => dispatch({ type: "filterChanged", filter: value })}
          placeholder={t("panels.doc.history.filterPlaceholder")}
          label={t("panels.doc.history.filterLabel")}
          status={
            filteredSequences ? t("panels.doc.history.filterRows", { count: filteredSequences.length }) : undefined
          }
        />
      </PanelHeaderGroup>
    </PanelHeader>
  );

  if (empty) {
    return (
      <FullPanel fontSize="--panel-font-size" fontFamily="--monospace-font">
        {header}
        <EmptyState message={empty} />
      </FullPanel>
    );
  }

  const renderRow = (row: number) => {
    const sequence = sequenceOfRow(row);
    if (sequence === undefined) return null;
    const record = historyRecordAt(state, sequence);
    if (!record) {
      requestLoad(sequence);
      return <div className={styles.row}>&nbsp;</div>;
    }
    if (!afterOf(record) && record.sequence !== info?.newestSequence) requestLoad(sequence + 1);
    const cells = historyRowCells(rowInput(record));
    const previous = historyRecordAt(state, sequence - 1);
    const newFrame = previous !== undefined && previous.frame !== record.frame;
    const flow = classifyFlow(record, afterOf(record)?.regs.pc);
    const selected = state.selected === sequence;
    // --- An INT or NMI that starts a service span: folded, or opened by the user
    const span = folded && !filteredSequences ? spanByFirst.get(sequence) : undefined;
    const isFolded = !!span && !!folded?.foldedAt(sequence);
    const separatorText = span
      ? isFolded
        ? serviceSpanText(span, contextDecoder?.frameTactsPerBaseT)
        : cells.instruction
      : cells.instruction;
    return (
      <div
        className={classnames(styles.row, {
          [styles.separatorRow]: cells.separator,
          [styles.selectedRow]: selected,
          [styles.newestRow]: sequence === info?.newestSequence,
          [styles.cursorRow]: sequence === historySequence,
          [styles.frameStart]: newFrame
        })}
        title={newFrame ? t("panels.doc.history.frameTitle", { frame: String(record.frame) }) : undefined}
        onClick={() => select(sequence)}
        onDoubleClick={() => void goToSource(record)}
        onContextMenu={(e: ReactMouseEvent) => {
          e.preventDefault();
          select(sequence);
          menuApi.show(e);
        }}
      >
        <span className={styles.step}>{cells.step}</span>
        <span className={styles.time}>{cells.time}</span>
        {cells.separator ? (
          <span className={styles.separator}>
            {span && (
              <span
                className={styles.fold}
                role="button"
                aria-expanded={!isFolded}
                title={t(isFolded ? "panels.doc.history.unfoldService" : "panels.doc.history.foldService")}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleSpan(span.first);
                }}
              >
                {isFolded ? "▸" : "▾"}
              </span>
            )}
            {separatorText}
          </span>
        ) : (
          <>
            <span className={classnames(styles.address, disassemblyText.address)} style={{ width: addressWidth }}>
              {partitionLabels && Object.keys(partitionLabels).length > 0 && (
                <PartitionPrefix label={partitionLabelOf(record)} width={partitionWidth} />
              )}
              {hex4(record.regs.pc)}
            </span>
            <span className={classnames(styles.bytes, disassemblyText.opcodes)}>{cells.bytes}</span>
            <span className={styles.flow} title={flow.taken === false ? t("panels.doc.history.notTaken") : flow.kind}>
              {flow.taken === false ? "" : (FLOW_ICONS[flow.kind] ?? "")}
            </span>
            <span className={styles.instruction}>
              <InstructionText text={cells.instruction ?? ""} names={disassembly.peek(record)?.names} />
            </span>
            <span className={styles.source}>{cells.source}</span>
            <span className={styles.changes}>{cells.changes}</span>
          </>
        )}
      </div>
    );
  };

  return (
    <FullPanel classExt={styles.panel} fontSize="--panel-font-size" fontFamily="--monospace-font">
      {header}
      <div
        className={styles.body}
        tabIndex={0}
        onKeyDown={onKeyDown}
        data-version={disassemblyVersion}
      >
        <div
          className={styles.table}
          onWheel={(e) => {
            // --- Scrolling back through the history stops following the newest; the switch turns it on
            if (e.deltaY < 0 && state.followNewest)
              dispatch({ type: "followChanged", follow: false });
          }}
        >
          <VirtualizedList
            items={rowItems}
            apiLoaded={(api) => {
              const first = !listApi.current;
              listApi.current = api;
              if (first) scrollToNewest();
            }}
            renderItem={(idx) => <div key={idx}>{renderRow(idx)}</div>}
          />
        </div>
        {selectedRecord && (
          <HistoryDetail
            record={selectedRecord}
            after={selectedRecord ? afterOf(selectedRecord) : undefined}
            context={
              selectedRecord && contextDecoder?.describe(selectedRecord.context, partitionLabels)
            }
            frameTactUnit={contextDecoder?.frameTactUnit}
            newest={selectedRecord?.sequence === info?.newestSequence}
            step={selectedRecord ? historyStepOf(state, selectedRecord.sequence) : 0}
          />
        )}
      </div>
      <ContextMenu state={menuState} onClickOutside={() => menuApi.conceal()}>
        <ContextMenuItem text={t("panels.doc.history.menu.goToSource")} clicked={fromMenu(goToSource)} />
        <ContextMenuItem text={t("panels.doc.history.menu.showInDisassembly")} clicked={fromMenu(showInDisassembly)} />
        <ContextMenuItem text={t("panels.doc.history.menu.showInMemory")} clicked={fromMenu(showInMemory)} />
        <ContextMenuSeparator />
        <ContextMenuItem
          text={t("panels.doc.history.menu.copyRow")}
          clicked={fromMenu((r) => copyText(formatHistoryRow(rowInput(r))))}
        />
        <ContextMenuItem
          text={t("panels.doc.history.menu.copyRows")}
          clicked={fromMenu((r) => copyRows(r.sequence))}
        />
        <ContextMenuItem
          text={t("panels.doc.history.menu.exportRows")}
          disabled={running || exporting}
          clicked={fromMenu((r) => exportRows(r.sequence))}
        />
        <ContextMenuSeparator />
        <ContextMenuItem
          text={t("panels.doc.history.menu.setBreakpoint")}
          clicked={fromMenu((r) =>
            r.kind === HistoryKind.Instruction ? setBreakpoint(r) : undefined
          )}
        />
      </ContextMenu>
    </FullPanel>
  );
};

/** The detail pane: the full register set before and after the selected record (§4.6.1) */
const HistoryDetail = ({
  record,
  after,
  context,
  frameTactUnit,
  newest,
  step
}: {
  record?: HistoryRecord;
  after?: HistoryCpuState;
  context?: string;
  frameTactUnit?: string;
  newest: boolean;
  step: number;
}) => {
  const t = useT();
  if (!record) return <div className={styles.detail} />;
  const before = record.regs;
  const stepText = String(step).replace("-", "−");
  return (
    <div className={styles.detail}>
      <ScrollViewer thinScrollBar={true}>
        <div className={styles.detailContent}>
          <SectionHeader
            title={
              isSeparatorRecord(record)
                ? t("panels.doc.history.detail.step", { step: stepText })
                : t("panels.doc.history.detail.stepAt", { step: stepText, address: `$${hex4(before.pc)}` })
            }
          />
          <DataRow dense={true}>
            <DataLabel text={t("panels.doc.history.detail.register")} width="5ch" />
            <DataValue text={t("panels.doc.history.detail.before")} width="6ch" />
            <DataValue
              text={t(newest ? "panels.doc.history.detail.afterNow" : "panels.doc.history.detail.after")}
              width="11ch"
            />
          </DataRow>
          {record.m6502 && (
            <>
              {M6502_REGISTER_ROWS.map(([key, name]) => {
                const a = record.m6502![key];
                const b = after?.m6502?.[key];
                return (
                  <DataRow key={key} dense={true}>
                    <DataLabel text={name} width="5ch" />
                    <DataValue text={hex2(a)} width="6ch" />
                    <DataValue text={b === undefined ? "" : hex2(b)} width="11ch" changed={b !== undefined && a !== b} />
                  </DataRow>
                );
              })}
              <DataRow dense={true}>
                <DataLabel text="PC" width="5ch" />
                <DataValue text={hex4(before.pc)} width="6ch" />
                <DataValue
                  text={after ? hex4(after.regs.pc) : ""}
                  width="11ch"
                  changed={!!after && after.regs.pc !== before.pc}
                />
              </DataRow>
              {(["irqLine", "nmiLine"] as const).map((key) => (
                <DataRow key={key} dense={true}>
                  <DataLabel text={key === "irqLine" ? "IRQ" : "NMI"} width="5ch" />
                  <DataValue text={record.m6502![key] ? "1" : "0"} width="6ch" />
                  <DataValue
                    text={after?.m6502 ? (after.m6502[key] ? "1" : "0") : ""}
                    width="11ch"
                    changed={!!after?.m6502 && after.m6502[key] !== record.m6502![key]}
                  />
                </DataRow>
              ))}
            </>
          )}
          {!record.m6502 && REGISTER_ROWS.map(([key, name]) => {
            const a = before[key] as number;
            const b = after?.regs[key] as number | undefined;
            return (
              <DataRow key={key} dense={true}>
                <DataLabel text={name} width="5ch" />
                <DataValue text={hex4(a)} width="6ch" />
                <DataValue
                  text={b === undefined ? "" : hex4(b)}
                  width="11ch"
                  changed={b !== undefined && a !== b}
                />
              </DataRow>
            );
          })}
          {!record.m6502 && (
            <>
              <DataRow dense={true}>
                <DataLabel text="IFF1" width="5ch" />
                <DataValue text={before.iff1 ? "1" : "0"} width="6ch" />
                <DataValue
                  text={after ? (after.regs.iff1 ? "1" : "0") : ""}
                  width="11ch"
                  changed={!!after && after.regs.iff1 !== before.iff1}
                />
              </DataRow>
              <DataRow dense={true}>
                <DataLabel text="IM" width="5ch" />
                <DataValue text={String(before.interruptMode)} width="6ch" />
                <DataValue
                  text={after ? String(after.regs.interruptMode) : ""}
                  width="11ch"
                  changed={!!after && after.regs.interruptMode !== before.interruptMode}
                />
              </DataRow>
            </>
          )}
          <SectionHeader title={t("panels.doc.history.detail.when")} />
          <DataRow dense={true}>
            <DataLabel text={t("panels.doc.history.detail.frame")} width="7ch" />
            <DataValue text={record.frame.toLocaleString("en-US")} />
          </DataRow>
          <DataRow dense={true}>
            <DataLabel text="Tact" width="7ch" />
            <DataValue
              text={`${record.frameTact.toLocaleString("en-US")}${frameTactUnit ? ` (${frameTactUnit})` : ""}`}
            />
          </DataRow>
          {record.repeat > 1 && (
            <DataRow dense={true}>
              <DataLabel
                text={t(record.kind === HistoryKind.DmaHold ? "panels.doc.history.detail.held" : "panels.doc.history.detail.repeats")}
                width="7ch"
              />
              <DataValue
                text={`${record.repeat.toLocaleString("en-US")}${record.kind === HistoryKind.DmaHold ? " T" : ""}`}
              />
            </DataRow>
          )}
          {context && record.kind === HistoryKind.Instruction && (
            <>
              <SectionHeader title={t("panels.doc.history.detail.memoryMap")} />
              <div className={styles.context}>{context}</div>
            </>
          )}
        </div>
      </ScrollViewer>
    </div>
  );
};

function hex2(value: number): string {
  return value.toString(16).toUpperCase().padStart(2, "0");
}

function hex4(value: number): string {
  return value.toString(16).toUpperCase().padStart(4, "0");
}

export const createExecutionHistoryPanel = ({ document, viewState }: DocumentProps) => (
  <ExecutionHistoryPanel document={document} viewState={viewState} />
);
