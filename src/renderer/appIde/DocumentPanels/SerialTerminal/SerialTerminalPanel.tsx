import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import {
  appendSerialText,
  SERIAL_LINE_ENDINGS,
  type SerialLineEnding
} from "@common/serial/serialTypes";
import { useT } from "@common/i18n/useT";
import type { MessageKey } from "@common/i18n/keys.generated";
import { SmallIconButton } from "@controls/IconButton";
import { LabeledSwitch } from "@controls/LabeledSwitch";
import Dropdown from "@controls/Dropdown";
import { TextInput } from "@controls/TextInput";
import { EmptyState, PanelHeader, PanelHeaderGroup } from "@renderer/controls/data";
import { FullPanel } from "@renderer/controls/layout/Panels";
import { useEmuApi } from "@renderer/core/EmuApi";
import { useMainApi } from "@renderer/core/MainApi";
import { useAppServices } from "@renderer/appIde/services/AppServicesProvider";
import type { DocumentProps } from "@renderer/features/documents/DocumentsContainer";
import { useEmuStateListener } from "../../useStateRefresh";
import styles from "./SerialTerminalPanel.module.scss";

/**
 * The Serial Terminal document (`dev/plans/TEC1G_PLAN.md` §3.7, D14): machine-neutral. It shows the text the
 * machine sends on its serial line, sends what the user types (with the chosen line ending, no local echo by
 * default: the machine echoes), a file's bytes, or the project's program as Intel HEX. The line's baud is a machine
 * setting (Machine › Serial); the terminal shows it.
 */

/** The terminal keeps at most this many characters, the newest */
const TEXT_CAP = 200_000;

const ENDING_KEYS: Record<SerialLineEnding, MessageKey> = {
  cr: "panels.doc.serial.ending.cr",
  lf: "panels.doc.serial.ending.lf",
  crlf: "panels.doc.serial.ending.crlf"
};

const SerialTerminalPanel = (_props: DocumentProps) => {
  const t = useT();
  const emuApi = useEmuApi();
  const mainApi = useMainApi();
  const { ideCommandsService } = useAppServices();

  // --- A text for each of the machine's lines, so that switching between two shows each as it was
  const [port, setPort] = useState(0);
  const [texts, setTexts] = useState<Record<number, string>>({});
  const pendingCrRef = useRef<Record<number, boolean>>({});
  const text = texts[port] ?? "";
  const setText = useCallback(
    (change: (old: string) => string) => setTexts((all) => ({ ...all, [port]: change(all[port] ?? "") })),
    [port]
  );
  const [status, setStatus] = useState<{ baud: number; pending: number; ports?: readonly string[] }>();
  const [unavailable, setUnavailable] = useState(false);
  const [input, setInput] = useState("");
  const [ending, setEnding] = useState<SerialLineEnding>("cr");
  const [echo, setEcho] = useState(false);
  const [message, setMessage] = useState<string>();
  const outputRef = useRef<HTMLPreElement>(null);

  const refresh = useCallback(async () => {
    try {
      const bytes = await emuApi.serialReceive(port);
      if (bytes.length > 0) {
        setText((old) => {
          const r = appendSerialText(old, bytes, pendingCrRef.current[port] ?? false);
          pendingCrRef.current[port] = r.pendingCr;
          return r.text.length > TEXT_CAP ? r.text.slice(r.text.length - TEXT_CAP) : r.text;
        });
      }
      const now = await emuApi.getSerialStatus(port);
      setStatus(now);
      // --- Another machine took over, and it does not have this line
      if (port > 0 && port >= (now.ports?.length ?? 1)) setPort(0);
      setUnavailable(false);
    } catch {
      setUnavailable(true);
    }
  }, [emuApi, port, setText]);
  useEmuStateListener(emuApi, refresh);

  // --- While the machine runs, the state listener fires; a slow poll keeps a paused terminal's queue count true
  useEffect(() => {
    const id = setInterval(() => void refresh(), 250);
    return () => clearInterval(id);
  }, [refresh]);

  // --- New text scrolls into view
  useLayoutEffect(() => {
    const el = outputRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [text]);

  const send = async (bytes: number[]) => {
    const taken = await emuApi.serialSend(bytes, port);
    setMessage(taken < bytes.length ? t("panels.doc.serial.queueFull") : undefined);
    await refresh();
  };

  const sendLine = async () => {
    const line = input + SERIAL_LINE_ENDINGS[ending];
    if (echo) setText((old) => old + input + "\n");
    setInput("");
    await send(Array.from(line, (c) => c.charCodeAt(0) & 0xff));
  };

  const sendFile = async () => {
    const file = await mainApi.showOpenFileDialog(undefined, "serialSendFile");
    if (!file) return;
    const data = await mainApi.readBinaryFile(file);
    await send(Array.from(data));
  };

  const sendProgram = async () => {
    const result = await ideCommandsService.executeCommand("serial-send-program");
    setMessage(result.finalMessage);
  };

  const stop = async () => {
    await emuApi.serialClear(port);
    setMessage(undefined);
    await refresh();
  };

  if (unavailable) {
    return (
      <FullPanel fontSize="--panel-font-size" fontFamily="--monospace-font">
        <EmptyState message={t("panels.doc.serial.notAvailable")} />
      </FullPanel>
    );
  }

  return (
    <FullPanel fontSize="--panel-font-size" fontFamily="--monospace-font">
      <PanelHeader>
        <PanelHeaderGroup>
          <SmallIconButton iconName="trash" title={t("panels.doc.serial.clear")} clicked={() => setText(() => "")} />
          {!!status?.ports && (
            <Dropdown
              ariaLabel={t("panels.doc.serial.portLabel")}
              width="10ch"
              initialValue={String(port)}
              options={status.ports.map((name, i) => ({ value: String(i), label: t("panels.doc.serial.port", { name }) }))}
              onChanged={(v) => setPort(Number(v))}
            />
          )}
          <span className={styles.status} title={t("panels.doc.serial.baudTitle")}>
            {status ? t("panels.doc.serial.baud", { baud: status.baud }) : ""}
          </span>
          {!!status && status.pending > 0 && (
            <>
              <span className={styles.status}>{t("panels.doc.serial.pending", { count: status.pending })}</span>
              <SmallIconButton iconName="close" title={t("panels.doc.serial.stop")} clicked={() => void stop()} />
            </>
          )}
        </PanelHeaderGroup>
        <PanelHeaderGroup>
          <SmallIconButton iconName="file-code" title={t("panels.doc.serial.sendFile")} clicked={() => void sendFile()} />
          <SmallIconButton iconName="play" title={t("panels.doc.serial.sendProgram")} clicked={() => void sendProgram()} />
        </PanelHeaderGroup>
        {message && (
          <PanelHeaderGroup>
            <span className={styles.status}>{message}</span>
          </PanelHeaderGroup>
        )}
      </PanelHeader>

      <pre ref={outputRef} className={styles.output} aria-live="polite">
        {text}
      </pre>

      <div className={styles.inputRow}>
        <div className={styles.inputField}>
          <TextInput
            value={input}
            ariaLabel={t("panels.doc.serial.inputLabel")}
            placeholder={t("panels.doc.serial.inputPlaceholder")}
            onChange={setInput}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void sendLine();
              }
            }}
          />
        </div>
        <Dropdown
          ariaLabel={t("panels.doc.serial.endingLabel")}
          width="12ch"
          initialValue={ending}
          options={(Object.keys(ENDING_KEYS) as SerialLineEnding[]).map((k) => ({ value: k, label: t(ENDING_KEYS[k]) }))}
          onChanged={(v) => setEnding(v as SerialLineEnding)}
        />
        <LabeledSwitch
          value={echo}
          label={t("panels.doc.serial.echo")}
          title={t("panels.doc.serial.echoTitle")}
          clicked={(v: boolean) => setEcho(v)}
        />
      </div>
    </FullPanel>
  );
};

export const createSerialTerminalPanel = ({ document, viewState }: DocumentProps) => (
  <SerialTerminalPanel document={document} viewState={viewState} />
);
