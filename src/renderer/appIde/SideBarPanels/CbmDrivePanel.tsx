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
import { FlagValue, SimpleValue } from "@renderer/controls/data/registers";
import { DataPanel, DataRow, EmptyState, SectionHeader } from "@renderer/controls/data";
import regStyles from "@renderer/controls/data/Registers.module.scss";
import { toHexa2 } from "@renderer/appIde/services/ide-commands";
import { mediaFileName } from "@renderer/appEmu/machines/spectrumMedia";
import {
  cbmTrackText,
  type CbmDriveDebugState,
  type CbmDrivePanelState,
  type CbmDriveSense
} from "@emu/machines/commodore/cbmDriveState";
import { CbmViaSections } from "./CbmViaSections";

/** The token every value in this panel is drawn with, as in the other converted state panels */
const VALUE_FILL = "--color-state-value";

const SENSES: Record<CbmDriveSense, MessageKey> = {
  none: "panels.side.cbmDrive.sense.none",
  detach: "panels.side.cbmDrive.sense.detach",
  between: "panels.side.cbmDrive.sense.between",
  attach: "panels.side.cbmDrive.sense.attach"
};

/** The disk, the head and the read logic */
const DriveSections = ({ drive }: { drive: CbmDriveDebugState }) => {
  const t = useT();
  const diskFile = useSelector((s) => {
    const media = s.media?.[MEDIA_DISK_A];
    return media && typeof media === "object" && typeof media.diskFile === "string" ? (media.diskFile as string) : "";
  });
  return (
    <>
      <SectionHeader title={t("panels.side.cbmDrive.disk")} />
      <DataRow dense>
        <SimpleValue
          label="IMG"
          value={drive.inserted && diskFile ? mediaFileName(diskFile) : t("panels.side.cbmDrive.noDisk")}
          tooltip={drive.inserted && diskFile ? diskFile : t("panels.side.cbmDrive.image")}
          valueXclass={regStyles.stateValue}
          fullWidth
        />
      </DataRow>
      <DataRow dense>
        <FlagValue label="IN" value={drive.inserted} tooltip={t("panels.side.cbmDrive.inserted")} iconFill={VALUE_FILL} />
        <FlagValue label="WP" value={drive.writeProtected} tooltip={t("panels.side.cbmDrive.writeProtected")} iconFill={VALUE_FILL} />
      </DataRow>
      <DataRow dense>
        <SimpleValue
          label="WRIT"
          value={t("panels.side.cbmDrive.dirtyValue", { count: drive.dirtyTracks })}
          tooltip={t("panels.side.cbmDrive.dirty")}
          valueXclass={regStyles.stateValue}
          fullWidth
        />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="SENS" value={t(SENSES[drive.sense])} tooltip={t("panels.side.cbmDrive.sense")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>

      <SectionHeader title={t("panels.side.cbmDrive.head")} />
      <DataRow dense>
        <FlagValue label="MOTR" value={drive.motor} tooltip={t("panels.side.cbmDrive.motor")} iconFill={VALUE_FILL} />
        <FlagValue label="LED" value={drive.led} tooltip={t("panels.side.cbmDrive.led")} iconFill={VALUE_FILL} />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="TRK" value={cbmTrackText(drive.halfTrack)} tooltip={t("panels.side.cbmDrive.track")} valueXclass={regStyles.stateValue} />
        <SimpleValue label="HT" value={drive.halfTrack} tooltip={t("panels.side.cbmDrive.halfTrack")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="PHS" value={drive.stepperPhase} tooltip={t("panels.side.cbmDrive.phase")} valueXclass={regStyles.stateValue} />
        <SimpleValue label="DS" value={drive.density} tooltip={t("panels.side.cbmDrive.density")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <SimpleValue
          label="ANGL"
          value={t("panels.side.cbmDrive.angleValue", { degrees: drive.angle.toFixed(1) })}
          tooltip={t("panels.side.cbmDrive.angle")}
          valueXclass={regStyles.stateValue}
          fullWidth
        />
      </DataRow>
      <DataRow dense>
        <SimpleValue
          label="BIT"
          value={
            drive.trackBits
              ? t("panels.side.cbmDrive.cellValue", { cell: drive.cell, bits: drive.trackBits })
              : t("panels.side.cbmDrive.noFlux")
          }
          tooltip={t("panels.side.cbmDrive.cell")}
          valueXclass={regStyles.stateValue}
          fullWidth
        />
      </DataRow>

      <SectionHeader title={t("panels.side.cbmDrive.readLogic")} />
      <DataRow dense>
        <FlagValue label="SYNC" value={drive.sync} tooltip={t("panels.side.cbmDrive.sync")} iconFill={VALUE_FILL} />
        <FlagValue label="BRDY" value={drive.byteReady} tooltip={t("panels.side.cbmDrive.byteReady")} iconFill={VALUE_FILL} />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="BYTE" value={toHexa2(drive.byte)} tooltip={t("panels.side.cbmDrive.byte")} valueXclass={regStyles.stateValue} />
        <FlagValue label="SOE" value={drive.soe} tooltip={t("panels.side.cbmDrive.soe")} iconFill={VALUE_FILL} />
      </DataRow>
      <DataRow dense>
        <FlagValue label="WRT" value={drive.writeMode} tooltip={t("panels.side.cbmDrive.writeMode")} iconFill={VALUE_FILL} />
      </DataRow>
    </>
  );
};

/**
 * A Commodore machine's drive 8, a 1541 (`dev/plans/commodore/IDE_INTEGRATION.md` §6, step 7k): the disk and its write state,
 * the head (motor, LED, track and half-track, the stepper's phase, the density, the angle and the bit cell under
 * it), the read logic (SYNC, the latched byte, BYTE READY, SOE, write mode), and one VIA at a time (VIA 1 on the
 * serial bus, VIA 2 on the disk). Its 6502 is the CPU panel's, through the CPU selector. Read without side effects.
 */
export const CbmDrivePanel = () => {
  const t = useT();
  const emuApi = useEmuApi();
  const [viaIndex, setViaIndex] = useState(1);
  const [state, setState] = useState<CbmDrivePanelState>(null);

  // --- The listener's callback is renewed every render, so it reads the VIA selected now
  useEmuStateListener(emuApi, async () => setState(await emuApi.getCbmDriveState(viaIndex)));
  const select = (via: number) => {
    setViaIndex(via);
    void emuApi.getCbmDriveState(via).then(setState);
  };

  if (!state) {
    return (
      <DataPanel autoHeight>
        <EmptyState message={t("panels.side.cbmDrive.notAvailable")} />
      </DataPanel>
    );
  }
  if (!state.drive.attached) {
    return (
      <DataPanel autoHeight>
        <EmptyState message={t("panels.side.cbmDrive.detached")} />
      </DataPanel>
    );
  }

  return (
    <DataPanel autoHeight>
      <HistoryPresentBanner subject="cbmDrive" />
      <DataRow dense>
        <SimpleValue label="DEV" value={state.drive.device} tooltip={t("panels.side.cbmDrive.device")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DriveSections drive={state.drive} />
      <Separator />
      <DataRow dense>
        <Segmented
          label={t("panels.side.cbmDrive.selectorLabel")}
          value={viaIndex}
          options={[
            { value: 0, text: "VIA 1", title: t("panels.side.cbmDrive.via1") },
            { value: 1, text: "VIA 2", title: t("panels.side.cbmDrive.via2") }
          ]}
          onChange={select}
        />
      </DataRow>
      {state.via.number === viaIndex + 1 && <CbmViaSections via={state.via} irqTooltip="panels.side.cbmDrive.irq" />}
    </DataPanel>
  );
};
