import { useT } from "@common/i18n/useT";
import type { MessageKey } from "@common/i18n/keys.generated";
import { Bit8Value, BitValue, FlagValue, SimpleValue } from "@renderer/controls/data/registers";
import { DataLabel, DataRow, SectionHeader } from "@renderer/controls/data";
import regStyles from "@renderer/controls/data/Registers.module.scss";
import { toHexa2, toHexa4 } from "@renderer/appIde/services/ide-commands";
import type { CbmViaDebugState, CbmViaSrMode, CbmViaT1Mode } from "@emu/machines/commodore/cbmViaState";
import chipStyles from "./EpChipPanels.module.scss";

/** The token every value is drawn with, as in the other converted state panels */
const VALUE_FILL = "--color-state-value";

const T1_MODES: Record<CbmViaT1Mode, MessageKey> = {
  oneShot: "panels.side.cbmDrive.t1Mode.oneShot",
  continuous: "panels.side.cbmDrive.t1Mode.continuous",
  oneShotPb7: "panels.side.cbmDrive.t1Mode.oneShotPb7",
  squareWave: "panels.side.cbmDrive.t1Mode.squareWave"
};

const SR_MODES: Record<CbmViaSrMode, MessageKey> = {
  off: "panels.side.cbmDrive.srMode.off",
  inT2: "panels.side.cbmDrive.srMode.inT2",
  inPhi2: "panels.side.cbmDrive.srMode.inPhi2",
  inCb1: "panels.side.cbmDrive.srMode.inCb1",
  outFreeT2: "panels.side.cbmDrive.srMode.outFreeT2",
  outT2: "panels.side.cbmDrive.srMode.outT2",
  outPhi2: "panels.side.cbmDrive.srMode.outPhi2",
  outCb1: "panels.side.cbmDrive.srMode.outCb1"
};

/** The interrupt sources, by their bit in IFR/IER (the register's own names) */
const IFR_SOURCES: { name: string; tooltip: MessageKey }[] = [
  { name: "CA2", tooltip: "panels.side.cbmDrive.ifrCa2" },
  { name: "CA1", tooltip: "panels.side.cbmDrive.ifrCa1" },
  { name: "SR", tooltip: "panels.side.cbmDrive.ifrSr" },
  { name: "CB2", tooltip: "panels.side.cbmDrive.ifrCb2" },
  { name: "CB1", tooltip: "panels.side.cbmDrive.ifrCb1" },
  { name: "T2", tooltip: "panels.side.cbmDrive.ifrT2" },
  { name: "T1", tooltip: "panels.side.cbmDrive.ifrT1" }
];

/**
 * One VIA (6522): ports, timers, the control registers, interrupts and the handshake lines; a drive's (`CbmDrivePanel`) or
 * a VIC-20's own (`Vic20ViaPanel`), which differ in where the interrupt output goes.
 */
export const CbmViaSections = ({ via, irqLabel = "IRQ", irqTooltip }: { via: CbmViaDebugState; irqLabel?: "IRQ" | "NMI"; irqTooltip: MessageKey }) => {
  const t = useT();
  return (
    <>
      <SectionHeader title={t("panels.side.cbmDrive.ports")} />
      <DataRow dense>
        <Bit8Value label="ORA" value={via.ora} tooltip={t("panels.side.cbmDrive.ora")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <Bit8Value label="DDRA" value={via.ddra} tooltip={t("panels.side.cbmDrive.ddra")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <Bit8Value label="PA" value={via.portA} tooltip={t("panels.side.cbmDrive.portA")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <Bit8Value label="ORB" value={via.orb} tooltip={t("panels.side.cbmDrive.orb")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <Bit8Value label="DDRB" value={via.ddrb} tooltip={t("panels.side.cbmDrive.ddrb")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <Bit8Value label="PB" value={via.portB} tooltip={t("panels.side.cbmDrive.portB")} valueXclass={regStyles.stateValue} />
      </DataRow>

      <SectionHeader title={t("panels.side.cbmDrive.timer1")} />
      <DataRow dense>
        <SimpleValue label="CNT" value={`$${toHexa4(via.t1Counter)}`} tooltip={t("panels.side.cbmDrive.t1Counter")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="LAT" value={`$${toHexa4(via.t1Latch)}`} tooltip={t("panels.side.cbmDrive.t1Latch")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="MODE" value={t(T1_MODES[via.t1Mode])} tooltip={t("panels.side.cbmDrive.t1Mode")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>

      <SectionHeader title={t("panels.side.cbmDrive.timer2")} />
      <DataRow dense>
        <SimpleValue label="CNT" value={`$${toHexa4(via.t2Counter)}`} tooltip={t("panels.side.cbmDrive.t2Counter")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="LATL" value={toHexa2(via.t2LatchLow)} tooltip={t("panels.side.cbmDrive.t2LatchLow")} valueXclass={regStyles.stateValue} />
        <FlagValue label="PULS" value={via.t2Pulses} tooltip={t("panels.side.cbmDrive.t2Pulses")} iconFill={VALUE_FILL} />
      </DataRow>

      <SectionHeader title={t("panels.side.cbmDrive.control")} />
      <DataRow dense>
        <Bit8Value label="ACR" value={via.acr} tooltip={t("panels.side.cbmDrive.acr")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <Bit8Value label="PCR" value={via.pcr} tooltip={t("panels.side.cbmDrive.pcr")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <FlagValue label="PALT" value={via.paLatching} tooltip={t("panels.side.cbmDrive.paLatching")} iconFill={VALUE_FILL} />
        <FlagValue label="PBLT" value={via.pbLatching} tooltip={t("panels.side.cbmDrive.pbLatching")} iconFill={VALUE_FILL} />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="SR" value={toHexa2(via.sr)} tooltip={t("panels.side.cbmDrive.sr")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="SRM" value={t(SR_MODES[via.srMode])} tooltip={t("panels.side.cbmDrive.srMode")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>

      <SectionHeader title={t("panels.side.cbmDrive.interrupts")} />
      <DataRow dense>
        <span className={chipStyles.intName} />
        <DataLabel text="EN" title={t("panels.side.cbmDrive.ierEnabled")} xclass={chipStyles.intFlag} />
        <DataLabel text="FLG" title={t("panels.side.cbmDrive.ifrFlag")} xclass={chipStyles.intFlag} />
      </DataRow>
      {IFR_SOURCES.map((source, bit) => (
        <DataRow dense key={source.name}>
          <DataLabel text={source.name} title={t(source.tooltip)} xclass={chipStyles.intName} />
          <BitValue value={(via.ier >> bit) & 1} tooltip={t("panels.side.cbmDrive.ierEnabled")} iconFill={VALUE_FILL} xclass={chipStyles.intFlag} />
          <BitValue value={(via.ifr >> bit) & 1} tooltip={t("panels.side.cbmDrive.ifrFlag")} iconFill={VALUE_FILL} xclass={chipStyles.intFlag} />
        </DataRow>
      ))}
      <DataRow dense>
        <FlagValue label={irqLabel} value={via.irq} tooltip={t(irqTooltip)} iconFill={VALUE_FILL} />
      </DataRow>

      <SectionHeader title={t("panels.side.cbmDrive.handshake")} />
      <DataRow dense>
        <FlagValue label="CA1" value={via.ca1 !== 0} tooltip={t("panels.side.cbmDrive.line", { line: "CA1" })} iconFill={VALUE_FILL} />
        <FlagValue label="CA2" value={via.ca2 !== 0} tooltip={t("panels.side.cbmDrive.line", { line: "CA2" })} iconFill={VALUE_FILL} />
      </DataRow>
      <DataRow dense>
        <FlagValue label="CB1" value={via.cb1 !== 0} tooltip={t("panels.side.cbmDrive.line", { line: "CB1" })} iconFill={VALUE_FILL} />
        <FlagValue label="CB2" value={via.cb2 !== 0} tooltip={t("panels.side.cbmDrive.line", { line: "CB2" })} iconFill={VALUE_FILL} />
      </DataRow>
    </>
  );
};
