import type { SourceLevelDebugInfo } from "@abstractions/CompilerInfo";
import type { SourceActivationInfo, SourceStopInfo } from "@abstractions/SourceDebugInfo";
import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from "react";

import { MachineControllerState } from "@abstractions/MachineControllerState";
import { addSourceWatchAction, removeSourceWatchAction } from "@common/state/actions";
import { hasSourceLevelDebug } from "@renderer/appIde/utils/compiler-utils";
import { toHexa4 } from "@renderer/appIde/services/ide-commands";
import { useEmuStateListener } from "@renderer/appIde/useStateRefresh";
import { DataLabel, DataPanel, DataRow, DataSecondary, DataValue, EmptyState, SectionHeader } from "@renderer/controls/data";
import dataStyles from "@renderer/controls/data/Data.module.scss";
import { Icon } from "@renderer/controls/Icon";
import { IconButton } from "@renderer/controls/IconButton";
import { useEmuApi } from "@renderer/core/EmuApi";
import { useDispatch, useSelector, useStore } from "@renderer/core/RendererProvider";
import { useMainApi } from "@renderer/core/MainApi";
import { takeOverBeforeEdit } from "@renderer/appIde/commands/reverseDebugFork";
import { iconSizes } from "@renderer/theming/tokens/dimensions";

import { debugLanguageOf } from "../languages/registry";
import { buildSourceCallStack } from "./call-stack-model";
import { bankedMemoryView, bankPagesOf, dataPagesOf, encodeValue, memoryView, pagedMemoryView, type MemoryView } from "./value-decoder";
import { buildVariableSections, frameStatement, type VariableNode } from "./variables-model";
import { evaluateWatch } from "./watch-expression";
import styles from "./VariablesPanel.module.scss";
import { HistoryPresentBanner } from "../history/HistoryPresentBanner";
import { useT, type TFunction } from "@common/i18n/useT";

type Snapshot = { chain: SourceActivationInfo[]; stop?: SourceStopInfo; mem: MemoryView };

/**
 * The Variables panel of a Klive BASIC program (plan §10.7, §10.8): the FUNCTION results of the
 * last step, the parameters and locals of the frame selected in the Call Stack panel, the globals,
 * and the user's BASIC watch expressions — all decoded by type from a snapshot of memory taken
 * when the machine stops.
 */
export const VariablesPanel = () => {
  const t = useT();
  const result = useSelector((s) => s.compilation?.result);
  if (!hasSourceLevelDebug(result)) {
    return <EmptyState message={t("panels.side.variables.noProgram")} />;
  }
  return <SourceVariables info={result.sourceLevelDebug} />;
};

const SourceVariables = ({ info }: { info: SourceLevelDebugInfo }) => {
  const t = useT();
  const emuApi = useEmuApi();
  const mainApi = useMainApi();
  const store = useStore();
  const dispatch = useDispatch();
  const machineState = useSelector((s) => s.emulatorState?.machineState);
  const frame = useSelector((s) => s.ideView?.sourceFrame ?? 0);
  const watches = useSelector((s) => s.sourceWatches);
  // --- The program's language: how values, array types and local activations are written, and what a watch means
  const lang = useMemo(() => debugLanguageOf(info.language), [info]);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [draft, setDraft] = useState("");
  // --- A value being edited (§10.7): the row, the text typed so far, and why the last try failed
  const [editing, setEditing] = useState<{ id: string; text: string; error?: string }>();

  const refresh = useCallback(async () => {
    if (machineState !== MachineControllerState.Paused) {
      setSnapshot(undefined);
      return;
    }
    // --- CODEBANK: bank-local variables are read from their banks' pages, not from the window
    const codebank = info.extensions?.codebank;
    const variables = info.extensions?.variables ?? [];
    // --- And data outside the 64K from its own pages
    const pageNumbers = [...new Set([...bankPagesOf(variables, codebank), ...dataPagesOf(variables)])];
    const [chain, stop, memory, ...pages] = await Promise.all([
      emuApi.getSourceCallStack(),
      emuApi.getSourceStopInfo(),
      emuApi.getMemoryContents(),
      ...pageNumbers.map((page) => emuApi.getMemoryContents(page))
    ]);
    const fetched = new Map(pageNumbers.map((page, i) => [page, pages[i].memory]));
    const flat = pagedMemoryView(memoryView(memory.memory), fetched);
    const mem = codebank ? bankedMemoryView(flat, codebank, fetched) : flat;
    setSnapshot(chain ? { chain, stop, mem } : undefined);
  }, [emuApi, machineState, info]);

  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEmuStateListener(emuApi, refresh);

  const sections = useMemo(
    () => (snapshot ? buildVariableSections(info, snapshot.chain, frame, snapshot.stop, snapshot.mem, lang) : undefined),
    [info, snapshot, frame, lang]
  );
  const frameName = useMemo(() => {
    if (!snapshot) return "";
    const row = buildSourceCallStack(info, snapshot.chain, snapshot.stop, lang).find((r) => !("runtime" in r) && r.frame === frame);
    return row && !("runtime" in row) ? row.name : "";
  }, [info, snapshot, frame, lang]);

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const addWatch = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" || !draft.trim()) return;
    dispatch(addSourceWatchAction(draft.trim()));
    setDraft("");
  };

  const editable = (node: VariableNode) =>
    machineState === MachineControllerState.Paused &&
    node.address !== undefined &&
    node.bank === undefined &&
    node.valueType !== undefined &&
    !node.valueType.startsWith("str.");

  const commitEdit = async (node: VariableNode) => {
    if (!editing) return;
    const encoded = encodeValue(node.valueType!, node.type, editing.text);
    if ("error" in encoded) {
      setEditing({ ...editing, error: encoded.error });
      return;
    }
    // --- An edit in the past changes the past: take over there first, after asking (REVERSE_DEBUGGING_PLAN D12)
    if (!(await takeOverBeforeEdit({ store, emuApi, mainApi }, { kind: "editVariable", name: node.name }))) {
      setEditing(undefined);
      return;
    }
    for (let i = 0; i < encoded.bytes.length; i++) {
      await emuApi.setMemoryContent((node.address! + i) & 0xffff, encoded.bytes[i], 8, false);
    }
    setEditing(undefined);
    await refresh();
  };

  const renderNodes = (nodes: VariableNode[], depth: number) =>
    nodes.map((node) => {
      const open = expanded.has(node.id);
      return (
        <div key={node.id}>
          <DataRow
            hoverable
            clicked={node.expand ? () => toggle(node.id) : undefined}
            onDoubleClick={editable(node) ? () => setEditing({ id: node.id, text: node.value }) : undefined}
          >
            <span className={styles.indent} style={{ inlineSize: `calc(var(--space-3) * ${depth})` }} />
            <span className={styles.expander}>
              {node.expand && (
                <Icon
                  iconName={open ? "chevron-down" : "chevron-right"}
                  width={iconSizes.sm}
                  height={iconSizes.sm}
                  fill="--data-label"
                />
              )}
            </span>
            <DataLabel text={node.name} />
            {editing?.id === node.id ? (
              <input
                className={styles.valueEditor}
                aria-label={t("panels.side.variables.newValue", { name: node.name })}
                autoFocus
                value={editing.text}
                title={editing.error}
                aria-invalid={!!editing.error}
                onChange={(e) => setEditing({ id: node.id, text: e.target.value })}
                onBlur={() => setEditing(undefined)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void commitEdit(node);
                  else if (e.key === "Escape") setEditing(undefined);
                }}
              />
            ) : (
              <DataValue
                text={node.value}
                xclass={styles.value}
                title={valueTitle(t, node, editable(node))}
              />
            )}
            {editing?.id === node.id && editing.error && <span className={styles.watchError}>{editing.error}</span>}
            {node.type && <DataSecondary text={node.type} />}
          </DataRow>
          {open && node.expand && renderNodes(node.expand(), depth + 1)}
        </div>
      );
    });

  const ctx = snapshot
    ? { info, chain: snapshot.chain, frame, mem: snapshot.mem, lang, at: frameStatement(info, snapshot.chain, frame, snapshot.stop) }
    : undefined;

  return (
    <DataPanel autoHeight>
      <HistoryPresentBanner subject="variables" />
      {!sections && <EmptyState message={t("panels.side.variables.pause")} />}
      {sections && sections.returned.length > 0 && (
        <>
          <SectionHeader title={t("panels.side.variables.returned")} />
          {renderNodes(sections.returned, 0)}
        </>
      )}
      {sections?.locals && (
        <>
          <SectionHeader title={t("panels.side.variables.locals", { frame: frameName })} />
          {sections.localsFrameNotSetUp && <EmptyState message={t("panels.side.variables.frameNotSetUp")} motif={false} />}
          {renderNodes(sections.locals, 0)}
        </>
      )}
      {sections && (
        <>
          <SectionHeader title={t("panels.side.variables.globals")} />
          {sections.globals.length ? renderNodes(sections.globals, 0) : <EmptyState message={t("panels.side.variables.noGlobals")} motif={false} />}
        </>
      )}
      <SectionHeader title={t("panels.side.variables.watch")} />
      {(watches ?? []).map((text, i) => {
        const r = ctx ? evaluateWatch(text, ctx) : undefined;
        return (
          <DataRow key={`${i}:${text}`} hoverable>
            <span className={styles.expander} />
            <DataLabel text={text} />
            <DataValue
              text={!r ? "" : "error" in r ? r.error : r.text}
              xclass={r && "error" in r ? styles.watchError : styles.value}
            />
            {r && !("error" in r) && r.type && <DataSecondary text={r.type} />}
            <span className={styles.rowAction}>
              <IconButton
                iconName="trash"
                iconSize={14}
                buttonWidth={16}
                buttonHeight={16}
                noPadding
                title={t("panels.side.variables.removeWatch")}
                clicked={() => dispatch(removeSourceWatchAction(i))}
              />
            </span>
          </DataRow>
        );
      })}
      <div className={dataStyles.panelFilter}>
        <Icon iconName="plus" width={iconSizes.sm} height={iconSizes.sm} fill="--data-label" />
        <input
          className={dataStyles.panelFilterInput}
          type="text"
          aria-label={t("panels.side.variables.addWatchLabel")}
          placeholder={t("panels.side.variables.addWatchPlaceholder")}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={addWatch}
        />
      </div>
    </DataPanel>
  );
};

/** A value's tooltip: where it lives, and whether a double-click edits it */
function valueTitle(t: TFunction, node: VariableNode, editable: boolean): string {
  const address = node.address !== undefined ? `$${toHexa4(node.address)} (${node.address})` : undefined;
  const where =
    address === undefined
      ? node.bank !== undefined
        ? t("panels.side.variables.inBank", { bank: node.bank })
        : ""
      : node.bank !== undefined
        ? t("panels.side.variables.atInBank", { address, bank: node.bank })
        : t("panels.side.variables.at", { address });
  return editable ? `${where}\n${t("panels.side.variables.doubleClickToChange")}` : where;
}
