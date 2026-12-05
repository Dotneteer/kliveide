import { useState } from "react";
import { HistoryPresentBanner } from "../debugger/history/HistoryPresentBanner";
import { useEmuStateListener } from "../useStateRefresh";
import { useEmuApi } from "@renderer/core/EmuApi";
import { useT } from "@common/i18n/useT";
import type { MessageKey } from "@common/i18n/keys.generated";
import { Segmented } from "@renderer/features/memoryMap/FrameControls";
import { Separator } from "@renderer/controls/layout/Separator";
import { Bit8Value, BitValue, FlagValue, SimpleValue } from "@renderer/controls/data/registers";
import { DataLabel, DataPanel, DataRow, EmptyState, SectionHeader } from "@renderer/controls/data";
import regStyles from "@renderer/controls/data/Registers.module.scss";
import { toHexa2, toHexa4 } from "@renderer/appIde/services/ide-commands";
import type { C64CiaDebugState, C64CiaTimer, C64CiaTimerSource } from "@emu/machines/commodore/c64/C64DebugState";
import chipStyles from "./EpChipPanels.module.scss";

/** The token every value in this panel is drawn with, as in the other converted state panels */
const VALUE_FILL = "--color-state-value";

/** What a timer counts */
const SOURCES: Record<C64CiaTimerSource, MessageKey> = {
  phi2: "panels.side.c64Cia.source.phi2",
  cnt: "panels.side.c64Cia.source.cnt",
  timerA: "panels.side.c64Cia.source.timerA",
  timerACnt: "panels.side.c64Cia.source.timerACnt"
};

/** The interrupt sources, by their bit in the ICR */
const ICR_SOURCES: { name: string; tooltip: MessageKey }[] = [
  { name: "TA", tooltip: "panels.side.c64Cia.icrTimerA" },
  { name: "TB", tooltip: "panels.side.c64Cia.icrTimerB" },
  { name: "ALRM", tooltip: "panels.side.c64Cia.icrAlarm" },
  { name: "SP", tooltip: "panels.side.c64Cia.icrSerial" },
  { name: "FLG", tooltip: "panels.side.c64Cia.icrFlag" }
];

/** One timer: its counter and latch, the control register decoded */
const TimerSection = ({ timer, isB }: { timer: C64CiaTimer; isB: boolean }) => {
  const t = useT();
  return (
    <>
      <SectionHeader title={t(isB ? "panels.side.c64Cia.timerB" : "panels.side.c64Cia.timerA")} />
      <DataRow dense>
        <SimpleValue label="CNT" value={`$${toHexa4(timer.counter)}`} tooltip={t("panels.side.c64Cia.counter")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="LAT" value={`$${toHexa4(timer.latch)}`} tooltip={t("panels.side.c64Cia.latch")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>
      <DataRow dense>
        <Bit8Value
          label={isB ? "CRB" : "CRA"}
          value={timer.cr}
          tooltip={t(isB ? "panels.side.c64Cia.crb" : "panels.side.c64Cia.cra")}
          valueXclass={regStyles.stateValue}
        />
      </DataRow>
      <DataRow dense>
        <FlagValue label="RUN" value={timer.running} tooltip={t("panels.side.c64Cia.running")} iconFill={VALUE_FILL} />
        <FlagValue label="ONE" value={timer.oneShot} tooltip={t("panels.side.c64Cia.oneShot")} iconFill={VALUE_FILL} />
      </DataRow>
      <DataRow dense>
        <FlagValue
          label={isB ? "PB7" : "PB6"}
          value={timer.pbOn}
          tooltip={t(isB ? "panels.side.c64Cia.pb7" : "panels.side.c64Cia.pb6")}
          iconFill={VALUE_FILL}
        />
        <FlagValue label="TOG" value={timer.toggleMode} tooltip={t("panels.side.c64Cia.toggleMode")} iconFill={VALUE_FILL} />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="SRC" value={t(SOURCES[timer.source])} tooltip={t("panels.side.c64Cia.source")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>
    </>
  );
};

/**
 * The C64's two CIAs (`dev/plans/commodore/IDE_INTEGRATION.md` §6, step 7j), one at a time: CIA 1 ($DC00:
 * the keyboard, the joysticks, /IRQ) or CIA 2 ($DD00: the serial bus, the VIC-II's bank, the user port, /NMI).
 * The ports with their direction and pins, both timers, the interrupt sources, the time of day and its alarm,
 * and the serial port. Read without side effects: the panel never acknowledges an interrupt or latches the TOD.
 */
export const C64CiaPanel = () => {
  const t = useT();
  const emuApi = useEmuApi();
  const [index, setIndex] = useState(0);
  const [state, setState] = useState<C64CiaDebugState>(null);

  // --- The listener's callback is renewed every render, so it reads the CIA selected now
  useEmuStateListener(emuApi, async () => setState(await emuApi.getC64CiaState(index)));
  const select = (cia: number) => {
    setIndex(cia);
    void emuApi.getC64CiaState(cia).then(setState);
  };

  const selector = (
    <>
      <DataRow dense>
        <Segmented
          label={t("panels.side.c64Cia.selectorLabel")}
          value={index}
          options={[
            { value: 0, text: "CIA 1", title: t("panels.side.c64Cia.cia1") },
            { value: 1, text: "CIA 2", title: t("panels.side.c64Cia.cia2") }
          ]}
          onChange={select}
        />
      </DataRow>
      <Separator />
    </>
  );

  if (!state || state.number !== index + 1) {
    return (
      <DataPanel autoHeight>
        {selector}
        <EmptyState message={t("panels.side.c64Cia.notAvailable")} />
      </DataPanel>
    );
  }

  return (
    <DataPanel autoHeight>
      <HistoryPresentBanner subject="c64Cia" />
      {selector}
      <DataRow dense>
        <SimpleValue label="CHIP" value={state.model} tooltip={t("panels.side.c64Cia.chip")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>

      <SectionHeader title={t("panels.side.c64Cia.ports")} />
      <DataRow dense>
        <Bit8Value label="PRA" value={state.pra} tooltip={t("panels.side.c64Cia.pra")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <Bit8Value label="DDRA" value={state.ddra} tooltip={t("panels.side.c64Cia.ddra")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <Bit8Value label="PA" value={state.portA} tooltip={t("panels.side.c64Cia.portA")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <Bit8Value label="PRB" value={state.prb} tooltip={t("panels.side.c64Cia.prb")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <Bit8Value label="DDRB" value={state.ddrb} tooltip={t("panels.side.c64Cia.ddrb")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <Bit8Value label="PB" value={state.portB} tooltip={t("panels.side.c64Cia.portB")} valueXclass={regStyles.stateValue} />
      </DataRow>

      <TimerSection timer={state.timerA} isB={false} />
      <TimerSection timer={state.timerB} isB={true} />

      <SectionHeader title={t("panels.side.c64Cia.interrupts")} />
      <DataRow dense>
        <span className={chipStyles.intName} />
        <DataLabel text="EN" title={t("panels.side.c64Cia.icrEnabled")} xclass={chipStyles.intFlag} />
        <DataLabel text="LAT" title={t("panels.side.c64Cia.icrLatched")} xclass={chipStyles.intFlag} />
      </DataRow>
      {ICR_SOURCES.map((source, bit) => (
        <DataRow dense key={source.name}>
          <DataLabel text={source.name} title={t(source.tooltip)} xclass={chipStyles.intName} />
          <BitValue value={(state.mask >> bit) & 1} tooltip={t("panels.side.c64Cia.icrEnabled")} iconFill={VALUE_FILL} xclass={chipStyles.intFlag} />
          <BitValue value={(state.icr >> bit) & 1} tooltip={t("panels.side.c64Cia.icrLatched")} iconFill={VALUE_FILL} xclass={chipStyles.intFlag} />
        </DataRow>
      ))}
      <DataRow dense>
        <FlagValue
          label={index === 0 ? "IRQ" : "NMI"}
          value={state.irq}
          tooltip={t(index === 0 ? "panels.side.c64Cia.irq" : "panels.side.c64Cia.nmi")}
          iconFill={VALUE_FILL}
        />
      </DataRow>

      <SectionHeader title={t("panels.side.c64Cia.tod")} />
      <DataRow dense>
        <SimpleValue label="TIME" value={state.todText} tooltip={t("panels.side.c64Cia.todTime")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="ALRM" value={state.alarmText} tooltip={t("panels.side.c64Cia.todAlarm")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>
      <DataRow dense>
        <FlagValue label="RUN" value={!state.todStopped} tooltip={t("panels.side.c64Cia.todRunning")} iconFill={VALUE_FILL} />
        <FlagValue label="LTCH" value={state.todLatched} tooltip={t("panels.side.c64Cia.todLatched")} iconFill={VALUE_FILL} />
      </DataRow>
      <DataRow dense>
        <FlagValue label="50HZ" value={state.tod50Hz} tooltip={t("panels.side.c64Cia.tod50Hz")} iconFill={VALUE_FILL} />
      </DataRow>

      <SectionHeader title={t("panels.side.c64Cia.serial")} />
      <DataRow dense>
        <SimpleValue label="SDR" value={toHexa2(state.sdr)} tooltip={t("panels.side.c64Cia.sdr")} valueXclass={regStyles.stateValue} />
        <SimpleValue label="BITS" value={state.sdrBits} tooltip={t("panels.side.c64Cia.sdrBits")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <FlagValue label="OUT" value={state.sdrOutput} tooltip={t("panels.side.c64Cia.sdrOutput")} iconFill={VALUE_FILL} />
      </DataRow>
    </DataPanel>
  );
};
