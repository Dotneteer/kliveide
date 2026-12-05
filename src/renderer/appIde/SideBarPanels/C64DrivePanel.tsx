import { useState } from "react";
import { HistoryPresentBanner } from "../debugger/history/HistoryPresentBanner";
import { useEmuStateListener } from "../useStateRefresh";
import { useEmuApi } from "@renderer/core/EmuApi";
import { useSelector } from "@renderer/core/RendererProvider";
import { useT } from "@common/i18n/useT";
import type { MessageKey } from "@common/i18n/keys.generated";
import { MEDIA_DISK_A } from "@common/structs/project-const";
import { Segmented } from "@renderer/features/memoryMap/FrameControls";
import { Separator } from "@renderer/controls/layout/Separator";
import { Bit8Value, BitValue, FlagValue, SimpleValue } from "@renderer/controls/data/registers";
import { DataLabel, DataPanel, DataRow, EmptyState, SectionHeader } from "@renderer/controls/data";
import regStyles from "@renderer/controls/data/Registers.module.scss";
import { toHexa2, toHexa4 } from "@renderer/appIde/services/ide-commands";
import { mediaFileName } from "@renderer/appEmu/machines/spectrumMedia";
import {
  c64TrackText,
  type C64DriveDebugState,
  type C64DrivePanelState,
  type C64DriveSense,
  type C64ViaDebugState,
  type C64ViaSrMode,
  type C64ViaT1Mode
} from "@emu/machines/commodore/c64/C64DebugState";
import chipStyles from "./EpChipPanels.module.scss";

/** The token every value in this panel is drawn with, as in the other converted state panels */
const VALUE_FILL = "--color-state-value";

const SENSES: Record<C64DriveSense, MessageKey> = {
  none: "panels.side.c64Drive.sense.none",
  detach: "panels.side.c64Drive.sense.detach",
  between: "panels.side.c64Drive.sense.between",
  attach: "panels.side.c64Drive.sense.attach"
};

const T1_MODES: Record<C64ViaT1Mode, MessageKey> = {
  oneShot: "panels.side.c64Drive.t1Mode.oneShot",
  continuous: "panels.side.c64Drive.t1Mode.continuous",
  oneShotPb7: "panels.side.c64Drive.t1Mode.oneShotPb7",
  squareWave: "panels.side.c64Drive.t1Mode.squareWave"
};

const SR_MODES: Record<C64ViaSrMode, MessageKey> = {
  off: "panels.side.c64Drive.srMode.off",
  inT2: "panels.side.c64Drive.srMode.inT2",
  inPhi2: "panels.side.c64Drive.srMode.inPhi2",
  inCb1: "panels.side.c64Drive.srMode.inCb1",
  outFreeT2: "panels.side.c64Drive.srMode.outFreeT2",
  outT2: "panels.side.c64Drive.srMode.outT2",
  outPhi2: "panels.side.c64Drive.srMode.outPhi2",
  outCb1: "panels.side.c64Drive.srMode.outCb1"
};

/** The interrupt sources, by their bit in IFR/IER (the register's own names) */
const IFR_SOURCES: { name: string; tooltip: MessageKey }[] = [
  { name: "CA2", tooltip: "panels.side.c64Drive.ifrCa2" },
  { name: "CA1", tooltip: "panels.side.c64Drive.ifrCa1" },
  { name: "SR", tooltip: "panels.side.c64Drive.ifrSr" },
  { name: "CB2", tooltip: "panels.side.c64Drive.ifrCb2" },
  { name: "CB1", tooltip: "panels.side.c64Drive.ifrCb1" },
  { name: "T2", tooltip: "panels.side.c64Drive.ifrT2" },
  { name: "T1", tooltip: "panels.side.c64Drive.ifrT1" }
];

/** The disk, the head and the read logic */
const DriveSections = ({ drive }: { drive: C64DriveDebugState }) => {
  const t = useT();
  const diskFile = useSelector((s) => {
    const media = s.media?.[MEDIA_DISK_A];
    return media && typeof media === "object" && typeof media.diskFile === "string" ? (media.diskFile as string) : "";
  });
  return (
    <>
      <SectionHeader title={t("panels.side.c64Drive.disk")} />
      <DataRow dense>
        <SimpleValue
          label="IMG"
          value={drive.inserted && diskFile ? mediaFileName(diskFile) : t("panels.side.c64Drive.noDisk")}
          tooltip={drive.inserted && diskFile ? diskFile : t("panels.side.c64Drive.image")}
          valueXclass={regStyles.stateValue}
          fullWidth
        />
      </DataRow>
      <DataRow dense>
        <FlagValue label="IN" value={drive.inserted} tooltip={t("panels.side.c64Drive.inserted")} iconFill={VALUE_FILL} />
        <FlagValue label="WP" value={drive.writeProtected} tooltip={t("panels.side.c64Drive.writeProtected")} iconFill={VALUE_FILL} />
      </DataRow>
      <DataRow dense>
        <SimpleValue
          label="WRIT"
          value={t("panels.side.c64Drive.dirtyValue", { count: drive.dirtyTracks })}
          tooltip={t("panels.side.c64Drive.dirty")}
          valueXclass={regStyles.stateValue}
          fullWidth
        />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="SENS" value={t(SENSES[drive.sense])} tooltip={t("panels.side.c64Drive.sense")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>

      <SectionHeader title={t("panels.side.c64Drive.head")} />
      <DataRow dense>
        <FlagValue label="MOTR" value={drive.motor} tooltip={t("panels.side.c64Drive.motor")} iconFill={VALUE_FILL} />
        <FlagValue label="LED" value={drive.led} tooltip={t("panels.side.c64Drive.led")} iconFill={VALUE_FILL} />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="TRK" value={c64TrackText(drive.halfTrack)} tooltip={t("panels.side.c64Drive.track")} valueXclass={regStyles.stateValue} />
        <SimpleValue label="HT" value={drive.halfTrack} tooltip={t("panels.side.c64Drive.halfTrack")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="PHS" value={drive.stepperPhase} tooltip={t("panels.side.c64Drive.phase")} valueXclass={regStyles.stateValue} />
        <SimpleValue label="DS" value={drive.density} tooltip={t("panels.side.c64Drive.density")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <SimpleValue
          label="ANGL"
          value={t("panels.side.c64Drive.angleValue", { degrees: drive.angle.toFixed(1) })}
          tooltip={t("panels.side.c64Drive.angle")}
          valueXclass={regStyles.stateValue}
          fullWidth
        />
      </DataRow>
      <DataRow dense>
        <SimpleValue
          label="BIT"
          value={
            drive.trackBits
              ? t("panels.side.c64Drive.cellValue", { cell: drive.cell, bits: drive.trackBits })
              : t("panels.side.c64Drive.noFlux")
          }
          tooltip={t("panels.side.c64Drive.cell")}
          valueXclass={regStyles.stateValue}
          fullWidth
        />
      </DataRow>

      <SectionHeader title={t("panels.side.c64Drive.readLogic")} />
      <DataRow dense>
        <FlagValue label="SYNC" value={drive.sync} tooltip={t("panels.side.c64Drive.sync")} iconFill={VALUE_FILL} />
        <FlagValue label="BRDY" value={drive.byteReady} tooltip={t("panels.side.c64Drive.byteReady")} iconFill={VALUE_FILL} />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="BYTE" value={toHexa2(drive.byte)} tooltip={t("panels.side.c64Drive.byte")} valueXclass={regStyles.stateValue} />
        <FlagValue label="SOE" value={drive.soe} tooltip={t("panels.side.c64Drive.soe")} iconFill={VALUE_FILL} />
      </DataRow>
      <DataRow dense>
        <FlagValue label="WRT" value={drive.writeMode} tooltip={t("panels.side.c64Drive.writeMode")} iconFill={VALUE_FILL} />
      </DataRow>
    </>
  );
};

/** One VIA: ports, timers, the control registers, interrupts and the handshake lines */
const ViaSections = ({ via }: { via: C64ViaDebugState }) => {
  const t = useT();
  return (
    <>
      <SectionHeader title={t("panels.side.c64Drive.ports")} />
      <DataRow dense>
        <Bit8Value label="ORA" value={via.ora} tooltip={t("panels.side.c64Drive.ora")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <Bit8Value label="DDRA" value={via.ddra} tooltip={t("panels.side.c64Drive.ddra")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <Bit8Value label="PA" value={via.portA} tooltip={t("panels.side.c64Drive.portA")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <Bit8Value label="ORB" value={via.orb} tooltip={t("panels.side.c64Drive.orb")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <Bit8Value label="DDRB" value={via.ddrb} tooltip={t("panels.side.c64Drive.ddrb")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <Bit8Value label="PB" value={via.portB} tooltip={t("panels.side.c64Drive.portB")} valueXclass={regStyles.stateValue} />
      </DataRow>

      <SectionHeader title={t("panels.side.c64Drive.timer1")} />
      <DataRow dense>
        <SimpleValue label="CNT" value={`$${toHexa4(via.t1Counter)}`} tooltip={t("panels.side.c64Drive.t1Counter")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="LAT" value={`$${toHexa4(via.t1Latch)}`} tooltip={t("panels.side.c64Drive.t1Latch")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="MODE" value={t(T1_MODES[via.t1Mode])} tooltip={t("panels.side.c64Drive.t1Mode")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>

      <SectionHeader title={t("panels.side.c64Drive.timer2")} />
      <DataRow dense>
        <SimpleValue label="CNT" value={`$${toHexa4(via.t2Counter)}`} tooltip={t("panels.side.c64Drive.t2Counter")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="LATL" value={toHexa2(via.t2LatchLow)} tooltip={t("panels.side.c64Drive.t2LatchLow")} valueXclass={regStyles.stateValue} />
        <FlagValue label="PULS" value={via.t2Pulses} tooltip={t("panels.side.c64Drive.t2Pulses")} iconFill={VALUE_FILL} />
      </DataRow>

      <SectionHeader title={t("panels.side.c64Drive.control")} />
      <DataRow dense>
        <Bit8Value label="ACR" value={via.acr} tooltip={t("panels.side.c64Drive.acr")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <Bit8Value label="PCR" value={via.pcr} tooltip={t("panels.side.c64Drive.pcr")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <FlagValue label="PALT" value={via.paLatching} tooltip={t("panels.side.c64Drive.paLatching")} iconFill={VALUE_FILL} />
        <FlagValue label="PBLT" value={via.pbLatching} tooltip={t("panels.side.c64Drive.pbLatching")} iconFill={VALUE_FILL} />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="SR" value={toHexa2(via.sr)} tooltip={t("panels.side.c64Drive.sr")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="SRM" value={t(SR_MODES[via.srMode])} tooltip={t("panels.side.c64Drive.srMode")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>

      <SectionHeader title={t("panels.side.c64Drive.interrupts")} />
      <DataRow dense>
        <span className={chipStyles.intName} />
        <DataLabel text="EN" title={t("panels.side.c64Drive.ierEnabled")} xclass={chipStyles.intFlag} />
        <DataLabel text="FLG" title={t("panels.side.c64Drive.ifrFlag")} xclass={chipStyles.intFlag} />
      </DataRow>
      {IFR_SOURCES.map((source, bit) => (
        <DataRow dense key={source.name}>
          <DataLabel text={source.name} title={t(source.tooltip)} xclass={chipStyles.intName} />
          <BitValue value={(via.ier >> bit) & 1} tooltip={t("panels.side.c64Drive.ierEnabled")} iconFill={VALUE_FILL} xclass={chipStyles.intFlag} />
          <BitValue value={(via.ifr >> bit) & 1} tooltip={t("panels.side.c64Drive.ifrFlag")} iconFill={VALUE_FILL} xclass={chipStyles.intFlag} />
        </DataRow>
      ))}
      <DataRow dense>
        <FlagValue label="IRQ" value={via.irq} tooltip={t("panels.side.c64Drive.irq")} iconFill={VALUE_FILL} />
      </DataRow>

      <SectionHeader title={t("panels.side.c64Drive.handshake")} />
      <DataRow dense>
        <FlagValue label="CA1" value={via.ca1 !== 0} tooltip={t("panels.side.c64Drive.line", { line: "CA1" })} iconFill={VALUE_FILL} />
        <FlagValue label="CA2" value={via.ca2 !== 0} tooltip={t("panels.side.c64Drive.line", { line: "CA2" })} iconFill={VALUE_FILL} />
      </DataRow>
      <DataRow dense>
        <FlagValue label="CB1" value={via.cb1 !== 0} tooltip={t("panels.side.c64Drive.line", { line: "CB1" })} iconFill={VALUE_FILL} />
        <FlagValue label="CB2" value={via.cb2 !== 0} tooltip={t("panels.side.c64Drive.line", { line: "CB2" })} iconFill={VALUE_FILL} />
      </DataRow>
    </>
  );
};

/**
 * The C64's drive 8, a 1541 (`dev/plans/commodore/IDE_INTEGRATION.md` §6, step 7k): the disk and its write state,
 * the head (motor, LED, track and half-track, the stepper's phase, the density, the angle and the bit cell under
 * it), the read logic (SYNC, the latched byte, BYTE READY, SOE, write mode), and one VIA at a time (VIA 1 on the
 * serial bus, VIA 2 on the disk). Its 6502 is the CPU panel's, through the CPU selector. Read without side effects.
 */
export const C64DrivePanel = () => {
  const t = useT();
  const emuApi = useEmuApi();
  const [viaIndex, setViaIndex] = useState(1);
  const [state, setState] = useState<C64DrivePanelState>(null);

  // --- The listener's callback is renewed every render, so it reads the VIA selected now
  useEmuStateListener(emuApi, async () => setState(await emuApi.getC64DriveState(viaIndex)));
  const select = (via: number) => {
    setViaIndex(via);
    void emuApi.getC64DriveState(via).then(setState);
  };

  if (!state) {
    return (
      <DataPanel autoHeight>
        <EmptyState message={t("panels.side.c64Drive.notAvailable")} />
      </DataPanel>
    );
  }
  if (!state.drive.attached) {
    return (
      <DataPanel autoHeight>
        <EmptyState message={t("panels.side.c64Drive.detached")} />
      </DataPanel>
    );
  }

  return (
    <DataPanel autoHeight>
      <HistoryPresentBanner subject="c64Drive" />
      <DataRow dense>
        <SimpleValue label="DEV" value={state.drive.device} tooltip={t("panels.side.c64Drive.device")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DriveSections drive={state.drive} />
      <Separator />
      <DataRow dense>
        <Segmented
          label={t("panels.side.c64Drive.selectorLabel")}
          value={viaIndex}
          options={[
            { value: 0, text: "VIA 1", title: t("panels.side.c64Drive.via1") },
            { value: 1, text: "VIA 2", title: t("panels.side.c64Drive.via2") }
          ]}
          onChange={select}
        />
      </DataRow>
      {state.via.number === viaIndex + 1 && <ViaSections via={state.via} />}
    </DataPanel>
  );
};
