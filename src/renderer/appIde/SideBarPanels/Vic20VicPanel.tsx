import { useState } from "react";
import classnames from "classnames";
import { HistoryPresentBanner } from "../debugger/history/HistoryPresentBanner";
import { useEmuStateListener } from "../useStateRefresh";
import { useEmuApi } from "@renderer/core/EmuApi";
import { useT } from "@common/i18n/useT";
import type { MessageKey } from "@common/i18n/keys.generated";
import { Bit8Value, BitValue, FlagValue, SimpleValue } from "@renderer/controls/data/registers";
import { DataLabel, DataPanel, DataRow, DataValue, EmptyState, SectionHeader } from "@renderer/controls/data";
import regStyles from "@renderer/controls/data/Registers.module.scss";
import { toHexa2, toHexa4 } from "@renderer/appIde/services/ide-commands";
import type { Vic20VicDebugState, Vic20WindowState } from "@emu/machines/commodore/vic20/Vic20DebugState";
import chipStyles from "./EpChipPanels.module.scss";
import styles from "./Vic20VicPanel.module.scss";

/** The token every value in this panel is drawn with, as in the other converted state panels */
const VALUE_FILL = "--color-state-value";

const WINDOW_STATES: Record<Vic20WindowState, MessageKey> = {
  waits: "panels.side.vic20Vic.window.waits",
  closed: "panels.side.vic20Vic.window.closed",
  open: "panels.side.vic20Vic.window.open",
  runs: "panels.side.vic20Vic.window.runs",
  spills: "panels.side.vic20Vic.window.spills"
};

/** An RGBA word (the machine's palette) as a CSS colour: the swatch's colour is the data */
const rgbaCss = (rgba: number) => `rgb(${rgba & 0xff}, ${(rgba >>> 8) & 0xff}, ${(rgba >>> 16) & 0xff})`;
const hex4 = (value: number) => `$${toHexa4(value)}`;

type FieldProps = { label: string; value: string | number; tooltip: string; fullWidth?: boolean };
const Field = (props: FieldProps) => <SimpleValue {...props} valueXclass={regStyles.stateValue} />;
const Flag = (props: { label: string; value: boolean; tooltip: string }) => <FlagValue {...props} iconFill={VALUE_FILL} />;

/**
 * The VIC-20's VIC (`dev/plans/commodore/VIC20.md`, step 9l): the beam, the text window as the registers ask for it and
 * as the VIC goes through it, the addresses it reads as the CPU knows them, the colours, the voices with the volume, and
 * the light pen's and the paddles' registers. Everything is read without side effects.
 */
export const Vic20VicPanel = () => {
  const t = useT();
  const emuApi = useEmuApi();
  const [state, setState] = useState<Vic20VicDebugState>(null);

  useEmuStateListener(emuApi, async () => setState(await emuApi.getVic20VicState()));

  if (!state) {
    return (
      <DataPanel autoHeight>
        <EmptyState message={t("panels.side.vic20Vic.notAvailable")} />
      </DataPanel>
    );
  }

  const colourRow = (label: string, tooltip: MessageKey, register: string, colour: number) => (
    <DataRow dense>
      <DataLabel text={label} title={t(tooltip)} xclass={chipStyles.swatchLabel} />
      <span className={chipStyles.swatches}>
        <span
          className={chipStyles.swatch}
          style={{ backgroundColor: rgbaCss(state.paletteRgb[colour]) }}
          title={t("panels.side.vic20Vic.colour", { what: register, index: colour })}
        />
      </span>
      <DataValue text={String(colour)} xclass={regStyles.stateValue} />
    </DataRow>
  );

  return (
    <DataPanel autoHeight>
      <HistoryPresentBanner subject="vic20Vic" />
      <SectionHeader title={t("panels.side.vic20Vic.beam")} />
      <DataRow dense>
        <Field label="CHIP" value={state.chipName} tooltip={t("panels.side.vic20Vic.chip")} fullWidth />
      </DataRow>
      <DataRow dense>
        <Field label="FRM" value={state.frames} tooltip={t("panels.side.vic20Vic.frames")} fullWidth />
      </DataRow>
      <DataRow dense>
        <Field label="LINE" value={state.line} tooltip={t("panels.side.vic20Vic.line", { lines: state.linesPerFrame })} />
        <Field label="CYC" value={state.cycle} tooltip={t("panels.side.vic20Vic.cycle", { cycles: state.cyclesPerLine })} />
      </DataRow>
      <DataRow dense>
        <Flag label="ILCE" value={state.interlace} tooltip={t("panels.side.vic20Vic.interlace")} />
        <Flag label="HALF" value={state.halfField} tooltip={t("panels.side.vic20Vic.halfField")} />
      </DataRow>
      <DataRow dense>
        <Field label="BUS" value={toHexa2(state.bus)} tooltip={t("panels.side.vic20Vic.bus")} />
      </DataRow>

      <SectionHeader title={t("panels.side.vic20Vic.window")} />
      <DataRow dense>
        <Field label="X" value={state.originX} tooltip={t("panels.side.vic20Vic.originX")} />
        <Field label="Y" value={state.originY} tooltip={t("panels.side.vic20Vic.originY")} />
      </DataRow>
      <DataRow dense>
        <Field label="COLS" value={state.columns} tooltip={t("panels.side.vic20Vic.columns")} />
        <Field label="ROWS" value={state.rows} tooltip={t("panels.side.vic20Vic.rows")} />
      </DataRow>
      <DataRow dense>
        <Flag label="TALL" value={state.tall} tooltip={t("panels.side.vic20Vic.tall")} />
      </DataRow>

      <SectionHeader title={t("panels.side.vic20Vic.progress")} />
      <DataRow dense>
        <Field label="STAT" value={t(WINDOW_STATES[state.window])} tooltip={t("panels.side.vic20Vic.state")} fullWidth />
      </DataRow>
      <DataRow dense>
        <Field label="LEFT" value={state.rowsLeft} tooltip={t("panels.side.vic20Vic.rowsLeft")} />
        <Field label="CHRL" value={state.charLine} tooltip={t("panels.side.vic20Vic.charLine")} />
      </DataRow>
      <DataRow dense>
        <Field label="POS" value={state.rowStart} tooltip={t("panels.side.vic20Vic.rowStart")} />
        <Field label="READ" value={state.fetched} tooltip={t("panels.side.vic20Vic.fetched")} />
      </DataRow>
      <DataRow dense>
        <Field label="CODE" value={toHexa2(state.code)} tooltip={t("panels.side.vic20Vic.code")} />
        <Field label="COL" value={state.codeColour.toString(16).toUpperCase()} tooltip={t("panels.side.vic20Vic.codeColour")} />
      </DataRow>
      <DataRow dense>
        <Flag label="FTCH" value={state.fetching} tooltip={t("panels.side.vic20Vic.fetching")} />
      </DataRow>

      <SectionHeader title={t("panels.side.vic20Vic.memory")} />
      <DataRow dense>
        <Bit8Value label="9005" value={state.registers[5]} tooltip={t("panels.side.vic20Vic.r9005")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <Field label="SCRN" value={hex4(state.screenAddress)} tooltip={t("panels.side.vic20Vic.screen")} fullWidth />
      </DataRow>
      <DataRow dense>
        <Field label="CRAM" value={hex4(state.colourAddress)} tooltip={t("panels.side.vic20Vic.colourRam")} fullWidth />
      </DataRow>
      <DataRow dense>
        <Field
          label="CHAR"
          value={state.charRom ? t("panels.side.vic20Vic.charRomValue", { address: hex4(state.charAddress) }) : hex4(state.charAddress)}
          tooltip={t("panels.side.vic20Vic.char")}
          fullWidth
        />
      </DataRow>

      <SectionHeader title={t("panels.side.vic20Vic.colours")} />
      {colourRow("BG", "panels.side.vic20Vic.background", "$900F", state.background)}
      {colourRow("BRD", "panels.side.vic20Vic.border", "$900F", state.border)}
      {colourRow("AUX", "panels.side.vic20Vic.auxiliary", "$900E", state.auxiliary)}
      <DataRow dense>
        <Flag label="RVS" value={state.reversed} tooltip={t("panels.side.vic20Vic.reversed")} />
      </DataRow>

      <SectionHeader title={t("panels.side.vic20Vic.sound")} />
      <DataRow dense>
        <Field label="VOL" value={state.volume} tooltip={t("panels.side.vic20Vic.volume")} />
      </DataRow>
      <div className={styles.voiceList}>
        <DataRow dense>
          <DataLabel text="#" title={t("panels.side.vic20Vic.voiceNumber")} xclass={styles.colVoice} />
          <DataLabel text={t("panels.side.vic20Vic.voiceOn")} title={t("panels.side.vic20Vic.voiceOnTooltip")} xclass={chipStyles.intFlag} />
          <DataLabel text="VAL" title={t("panels.side.vic20Vic.voiceValue")} xclass={styles.colValue} />
          <DataLabel text="HZ" title={t("panels.side.vic20Vic.voiceHz")} xclass={styles.colHz} />
        </DataRow>
        {state.voices.map((voice, n) => (
          <DataRow dense key={n} index={n}>
            <DataValue text={n < 3 ? String(n + 1) : "N"} xclass={styles.colVoice} />
            <BitValue value={voice.on ? 1 : 0} tooltip={t("panels.side.vic20Vic.voiceOnTooltip")} iconFill={VALUE_FILL} xclass={chipStyles.intFlag} />
            <DataValue text={toHexa2(voice.value)} xclass={classnames(styles.colValue, regStyles.stateValue)} />
            <DataValue text={voice.frequencyHz.toFixed(1)} xclass={classnames(styles.colHz, regStyles.stateValue)} />
          </DataRow>
        ))}
      </div>

      <SectionHeader title={t("panels.side.vic20Vic.port")} />
      <DataRow dense>
        <Field label="LPX" value={toHexa2(state.lightPenX)} tooltip={t("panels.side.vic20Vic.lightPenX")} />
        <Field label="LPY" value={toHexa2(state.lightPenY)} tooltip={t("panels.side.vic20Vic.lightPenY")} />
      </DataRow>
      <DataRow dense>
        <Flag label="TAKN" value={state.lightPenTaken} tooltip={t("panels.side.vic20Vic.lightPenTaken")} />
        <Flag label="PEN" value={state.lightPenLow} tooltip={t("panels.side.vic20Vic.lightPenLow")} />
      </DataRow>
      <DataRow dense>
        <Field label="POTX" value={toHexa2(state.paddleX)} tooltip={t("panels.side.vic20Vic.paddleX")} />
        <Field label="POTY" value={toHexa2(state.paddleY)} tooltip={t("panels.side.vic20Vic.paddleY")} />
      </DataRow>
    </DataPanel>
  );
};
