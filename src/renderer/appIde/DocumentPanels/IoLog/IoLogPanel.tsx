import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import classnames from "classnames";

import {
  decodeIoLog,
  ioDeviceOf,
  ioValueMeaning,
  type IoLogRecord,
  type IoPortMap
} from "@common/ioLog/ioLog";
import { useT } from "@common/i18n/useT";
import type { MessageKey } from "@common/i18n/keys.generated";
import { SmallIconButton } from "@controls/IconButton";
import { LabeledSwitch } from "@controls/LabeledSwitch";
import { EmptyState, PanelHeader, PanelHeaderGroup } from "@renderer/controls/data";
import { FullPanel } from "@renderer/controls/layout/Panels";
import ScrollViewer from "@renderer/controls/ScrollViewer";
import { useEmuApi } from "@renderer/core/EmuApi";
import { useAppServices } from "@renderer/appIde/services/AppServicesProvider";
import type { DocumentProps } from "@renderer/features/documents/DocumentsContainer";
import { useEmuStateListener } from "../../useStateRefresh";
import styles from "./IoLogPanel.module.scss";

/**
 * The I/O Log document: every CPU port access of a machine
 * whose core keeps the shared I/O log, with the device the machine's port map names and the bits of the
 * value. Opening it switches the core's recording on; closing it switches it off. The device, access and
 * bit names are hardware terms from the port map, shown as they are.
 */

/** The table shows at most this many rows, the newest */
const ROW_CAP = 1000;

type Filter = "all" | "writes" | "reads";

const FILTER_KEYS: Record<Filter, MessageKey> = {
  all: "panels.doc.ioLog.filter.all",
  writes: "panels.doc.ioLog.filter.writes",
  reads: "panels.doc.ioLog.filter.reads"
};

const fmt = (n: number) => Math.round(n).toLocaleString("en");
const hex2 = (v: number) => `$${(v & 0xff).toString(16).toUpperCase().padStart(2, "0")}`;
const hex4 = (v: number) => `$${(v & 0xffff).toString(16).toUpperCase().padStart(4, "0")}`;

const IoLogPanel = (_props: DocumentProps) => {
  const t = useT();
  const emuApi = useEmuApi();
  const { ideCommandsService } = useAppServices();

  const [recording, setRecording] = useState(true);
  const recordingRef = useRef(true);
  const recordsRef = useRef<IoLogRecord[]>([]);
  const countRef = useRef(0);
  const portMapRef = useRef<IoPortMap>();
  const [version, setVersion] = useState(0);
  const [meta, setMeta] = useState<{ count: number; capacity: number }>();
  const [unavailable, setUnavailable] = useState(false);
  // --- A machine with sector transfers logs each as one row, unless asked for every byte
  const [eachByte, setEachByte] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");

  // --- Incremental reads: only the records written since the last one (or all, after a clear)
  const refresh = useCallback(async () => {
    try {
      if (recordingRef.current) await emuApi.setIoLogRecording(true);
      let since = countRef.current;
      let result = await emuApi.getIoLog(since);
      if (result.log.count < since) {
        // --- Cleared, or a new machine: start over
        recordsRef.current = [];
        since = 0;
        result = await emuApi.getIoLog(0);
      }
      const { log, portMap } = result;
      portMapRef.current = portMap;
      const fresh = decodeIoLog(log);
      if (fresh.length > 0) {
        const all = recordsRef.current.concat(fresh);
        recordsRef.current = all.length > log.capacity ? all.slice(all.length - log.capacity) : all;
      }
      countRef.current = log.count;
      setMeta({ count: log.count, capacity: log.capacity });
      setUnavailable(false);
      setVersion((v) => v + 1);
    } catch {
      setUnavailable(true);
    }
  }, [emuApi]);
  useEmuStateListener(emuApi, refresh);

  // --- The ring records while the document is open
  useEffect(() => {
    void emuApi.setIoLogRecording(true).catch(() => undefined);
    void refresh();
    return () => {
      void emuApi.setIoLogEachByte(false).catch(() => undefined);
      void emuApi.setIoLogRecording(false).catch(() => undefined);
    };
  }, [emuApi, refresh]);

  const toggleRecording = async (on: boolean) => {
    recordingRef.current = on;
    setRecording(on);
    await emuApi.setIoLogRecording(on);
  };
  const toggleEachByte = async (on: boolean) => {
    setEachByte(on);
    await emuApi.setIoLogEachByte(on);
  };
  const clear = async () => {
    await emuApi.clearIoLog();
    recordsRef.current = [];
    countRef.current = 0;
    await refresh();
  };

  const shown = useMemo(() => {
    const list = recordsRef.current.filter(
      // --- An event row (an NMI, a serial byte) shows under every filter: it explains the accesses around it
      (r) => filter === "all" || r.event !== undefined || (filter === "reads" ? r.read : !r.read)
    );
    return list.length > ROW_CAP ? { rows: list.slice(list.length - ROW_CAP), hidden: list.length - ROW_CAP } : { rows: list, hidden: 0 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, filter]);

  if (unavailable) {
    return (
      <FullPanel fontSize="--panel-font-size" fontFamily="--monospace-font">
        <EmptyState message={t("panels.doc.ioLog.notAvailable")} />
      </FullPanel>
    );
  }

  const reveal = (pc: number) => void ideCommandsService.executeCommand(`show-disass ${hex4(pc)}`);
  const portMap = portMapRef.current;

  return (
    <FullPanel fontSize="--panel-font-size" fontFamily="--monospace-font">
      <PanelHeader>
        <PanelHeaderGroup>
          <LabeledSwitch
            value={recording}
            label={t("panels.doc.ioLog.record")}
            title={t("panels.doc.ioLog.recordTitle")}
            clicked={(v: boolean) => void toggleRecording(v)}
          />
          {portMap?.operations?.some((o) => o.block) && (
            <LabeledSwitch
              value={eachByte}
              label={t("panels.doc.ioLog.eachByte")}
              title={t("panels.doc.ioLog.eachByteTitle")}
              clicked={(v: boolean) => void toggleEachByte(v)}
            />
          )}
          <SmallIconButton iconName="trash" title={t("panels.doc.ioLog.clear")} clicked={() => void clear()} />
        </PanelHeaderGroup>
        <PanelHeaderGroup>
          <span className={styles.segmented} role="group" title={t("panels.doc.ioLog.filterTitle")}>
            {(Object.keys(FILTER_KEYS) as Filter[]).map((f) => (
              <button
                key={f}
                type="button"
                className={classnames(styles.segment, { [styles.segmentOn]: f === filter })}
                aria-pressed={f === filter}
                onClick={() => setFilter(f)}
              >
                {t(FILTER_KEYS[f])}
              </button>
            ))}
          </span>
        </PanelHeaderGroup>
        <PanelHeaderGroup>
          <span className={classnames(styles.held, { [styles.full]: !!meta && meta.count > meta.capacity })}>
            {meta ? t("panels.doc.ioLog.held", { used: Math.min(meta.count, meta.capacity), capacity: meta.capacity }) : ""}
          </span>
        </PanelHeaderGroup>
      </PanelHeader>

      {shown.rows.length === 0 ? (
        <EmptyState message={recording ? t("panels.doc.ioLog.waiting") : t("panels.doc.ioLog.paused")} />
      ) : (
        <div className={styles.body}>
          <ScrollViewer>
            {shown.hidden > 0 && <div className={styles.muted}>{t("panels.doc.ioLog.olderHidden", { count: shown.hidden })}</div>}
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{t("panels.doc.ioLog.col.frame")}</th>
                  <th>{t("panels.doc.ioLog.col.tState")}</th>
                  <th>PC</th>
                  <th>{t("panels.doc.ioLog.col.access")}</th>
                  <th>{t("panels.doc.ioLog.col.device")}</th>
                  <th>{t("panels.doc.ioLog.col.byte")}</th>
                  <th>{t(portMap?.operations ? "panels.doc.ioLog.col.meaning" : "panels.doc.ioLog.col.bits")}</th>
                </tr>
              </thead>
              <tbody>
                {shown.rows.map((r) => (
                  <LogRow key={r.seq} record={r} portMap={portMap} onReveal={reveal} />
                ))}
              </tbody>
            </table>
          </ScrollViewer>
        </div>
      )}
    </FullPanel>
  );
};

const LogRow = ({
  record: r,
  portMap,
  onReveal
}: {
  record: IoLogRecord;
  portMap?: IoPortMap;
  onReveal: (pc: number) => void;
}) => {
  const t = useT();
  if (r.event === "nmi") return <NmiRow record={r} portMap={portMap} onReveal={onReveal} />;
  if (r.event === "serial") return <SerialRow record={r} />;
  if (r.event === "block") return <BlockRow record={r} portMap={portMap} onReveal={onReveal} />;
  const info = ioDeviceOf(portMap, r);
  return (
    <tr>
      <td>{fmt(r.frame)}</td>
      <td>{fmt(r.tact)}</td>
      <td>
        <button type="button" className={styles.pc} title={t("panels.doc.ioLog.pcTitle")} onClick={() => onReveal(r.pc)}>
          {hex4(r.pc)}
        </button>
      </td>
      <td>{`${r.read ? "IN" : "OUT"} ${hex4(r.port)}`}</td>
      <td className={styles.secondary}>
        {info ? `${info.name}${info.effect ? `: ${info.effect}` : ""}` : t("panels.doc.ioLog.noDevice")}
      </td>
      <td className={classnames({ [styles.readValue]: r.read })}>{hex2(r.value)}</td>
      <td className={styles.meaning}>{ioValueMeaning(info, r.value)}</td>
    </tr>
  );
};

/** A disk sector's bytes as one row: which sector, or what stopped it */
const BlockRow = ({
  record: r,
  portMap,
  onReveal
}: {
  record: IoLogRecord;
  portMap?: IoPortMap;
  onReveal: (pc: number) => void;
}) => {
  const t = useT();
  const info = ioDeviceOf(portMap, r);
  const perTrack = info?.block?.perTrack ?? 1;
  return (
    <tr>
      <td>{fmt(r.frame)}</td>
      <td>{fmt(r.tact)}</td>
      <td>
        <button type="button" className={styles.pc} title={t("panels.doc.ioLog.pcTitle")} onClick={() => onReveal(r.pc)}>
          {hex4(r.pc)}
        </button>
      </td>
      <td>{r.read ? "IN" : "OUT"}</td>
      <td className={styles.secondary}>{`${info?.name ?? ""} ${t("panels.doc.ioLog.blockBytes", { count: info?.block?.bytes ?? 0 })}`}</td>
      <td />
      <td className={styles.meaning}>
        {r.blockError
          ? t("panels.doc.ioLog.blockError", { error: r.port })
          : t("panels.doc.ioLog.blockPlace", {
              disk: r.value,
              track: Math.floor(r.port / perTrack),
              sector: r.port % perTrack
            })}
      </td>
    </tr>
  );
};

/** The CPU took an NMI at `pc`: the source is the board's (the port map's), the byte the core's */
const NmiRow = ({
  record: r,
  portMap,
  onReveal
}: {
  record: IoLogRecord;
  portMap?: IoPortMap;
  onReveal: (pc: number) => void;
}) => {
  const t = useT();
  return (
    <tr className={styles.event}>
      <td>{fmt(r.frame)}</td>
      <td>{fmt(r.tact)}</td>
      <td>
        <button type="button" className={styles.pc} title={t("panels.doc.ioLog.nmiPcTitle")} onClick={() => onReveal(r.pc)}>
          {hex4(r.pc)}
        </button>
      </td>
      <td>{`NMI ${hex4(r.port)}`}</td>
      <td className={styles.secondary}>{portMap?.nmi?.source ?? t("panels.doc.ioLog.nmi")}</td>
      <td>{hex2(r.value)}</td>
      <td className={styles.meaning}>{portMap?.nmi?.value ?? ""}</td>
    </tr>
  );
};

/**
 * A byte on a bit-banged serial line (`dev/plans/TEC1G_PLAN.md` §3.7, G4): sent (decoded from TX) or received (starting
 * on RX). The PC column is empty: the byte is the line's, not one instruction's.
 */
const SerialRow = ({ record: r }: { record: IoLogRecord }) => {
  const t = useT();
  const ch = r.value >= 0x20 && r.value < 0x7f ? `'${String.fromCharCode(r.value)}'` : "";
  return (
    <tr className={styles.event}>
      <td>{fmt(r.frame)}</td>
      <td>{fmt(r.tact)}</td>
      <td />
      <td>{`${r.read ? "RX" : "TX"} ${hex4(r.port)}`}</td>
      <td className={styles.secondary}>{r.read ? t("panels.doc.ioLog.serialRx") : t("panels.doc.ioLog.serialTx")}</td>
      <td className={classnames({ [styles.readValue]: r.read })}>{hex2(r.value)}</td>
      <td className={styles.meaning}>{r.framingError ? t("panels.doc.ioLog.framingError") : ch}</td>
    </tr>
  );
};

export const createIoLogPanel = ({ document, viewState }: DocumentProps) => (
  <IoLogPanel document={document} viewState={viewState} />
);
