import { MEDIA_C64_CARTRIDGE, MEDIA_DISK_A, MEDIA_DISK_B, MEDIA_DOCK, MEDIA_MICRODRIVES, MEDIA_TAPE, MEDIA_VIC20_CARTRIDGE } from "@common/structs/project-const";
import type { MediaState } from "@common/state/AppState";
import { t } from "@common/i18n/i18n";
import type { CbmDriveStatus } from "@common/commodore/driveStatus";
import { tapeTimeText, type CbmTapeStatus } from "@common/commodore/tapeStatus";
import { cbmTrackText } from "@emu/machines/commodore/cbmDriveState";
import { c64ProfileOf } from "@emu/machines/commodore/c64/c64Profiles";

/**
 * One card of the ZX Spectrum media strip under the emulator screen.
 */
export type SpectrumMediaCard = {
  /** The medium the card stands for: MEDIA_TAPE, MEDIA_DISK_A/B, MEDIA_DOCK, MEDIA_C64_CARTRIDGE, MEDIA_VIC20_CARTRIDGE or MEDIA_MICRODRIVE_1/2 */
  mediaId: string;
  /** The card's title, e.g. "Tape" or "Drive A" (translated) */
  title: string;
  /** Disks: the drive letter (a Commodore drive's device number); Microdrives: the drive number - hardware, never translated */
  driveLetter?: "A" | "B" | "1" | "2" | "8";
  /** The file name shown on the card; undefined when nothing is inserted */
  fileName?: string;
  /** The full path, for the tooltip; undefined when nothing is inserted */
  fullPath?: string;
  /** What to show when nothing is inserted */
  emptyText: string;
  /** Disks and Microdrives: whether the medium is write-protected */
  writeProtected?: boolean;
  /** Microdrives and Commodore drives: the drive's motor is running */
  motorOn?: boolean;
  /** Commodore drives: the activity LED, shown only when the card has one (undefined: no LED) */
  led?: boolean;
  /** Commodore drives: the track under the head ("18", "18.5"), shown while the drive is on the bus */
  track?: string;
  /** The C64's Datasette: the counter ("1:05 / 10:31"; a blank's time alone) */
  counter?: string;
  /** The C64's Datasette: the motor lamp (undefined: no lamp) */
  motorLamp?: boolean;
};

/**
 * The last segment of a path. The renderer has no `path` module, and the main process stores
 * whatever separator its host uses, so both are accepted.
 */
export function mediaFileName(fullPath: string): string {
  const parts = fullPath.split(/[\\/]/);
  return parts[parts.length - 1] || fullPath;
}

/**
 * Describes the media strip's cards (their texts in the current display language; call it at render): always the tape, plus one card per floppy drive the model
 * has (the +3E's `diskSupport` config value: 0, 1 or 2), plus the Interface 1's two Microdrives when
 * it is connected, plus the cartridge on a Timex 2068.
 *
 * The media state is written by the main process (`zx-specrum-menus.ts`): the tape is a plain path
 * string ("" once ejected), a disk is `{ diskFile, writeProtected }` (`{}` once ejected).
 */
export function describeSpectrumMedia(
  media: MediaState | undefined,
  diskDrives: number,
  dock = false,
  microdrives?: { motors: number }
): SpectrumMediaCard[] {
  const cards: SpectrumMediaCard[] = [];
  const tapeFile = media?.[MEDIA_TAPE];
  const tapePath = typeof tapeFile === "string" && tapeFile ? tapeFile : undefined;
  cards.push({
    mediaId: MEDIA_TAPE,
    title: t("emu.media.tape.title"),
    fileName: tapePath ? mediaFileName(tapePath) : undefined,
    fullPath: tapePath,
    emptyText: t("emu.media.tape.empty")
  });

  const drives = Math.max(0, Math.min(2, diskDrives ?? 0));
  for (let i = 0; i < drives; i++) {
    const state = media?.[i ? MEDIA_DISK_B : MEDIA_DISK_A];
    const diskPath =
      state && typeof state === "object" && typeof state.diskFile === "string" && state.diskFile
        ? (state.diskFile as string)
        : undefined;
    const driveLetter = i ? "B" : "A";
    cards.push({
      mediaId: i ? MEDIA_DISK_B : MEDIA_DISK_A,
      title: t("emu.media.drive.title", { drive: driveLetter }),
      driveLetter,
      fileName: diskPath ? mediaFileName(diskPath) : undefined,
      fullPath: diskPath,
      emptyText: t("emu.media.drive.empty"),
      writeProtected: diskPath ? !!state.writeProtected : undefined
    });
  }
  // --- The Interface 1's two Microdrives (`dev/plans/MICRODRIVE_PLAN.md`), as `{ diskFile, writeProtected }`
  if (microdrives) {
    MEDIA_MICRODRIVES.forEach((mediaId, i) => {
      const state = media?.[mediaId];
      const file =
        state && typeof state === "object" && typeof state.diskFile === "string" && state.diskFile
          ? (state.diskFile as string)
          : undefined;
      const drive = i ? "2" : "1";
      cards.push({
        mediaId,
        title: t("emu.media.microdrive.title", { drive }),
        driveLetter: drive,
        fileName: file ? mediaFileName(file) : undefined,
        fullPath: file,
        emptyText: t("emu.media.microdrive.empty"),
        writeProtected: file ? !!state.writeProtected : undefined,
        motorOn: (microdrives.motors & (1 << i)) !== 0
      });
    });
  }
  if (dock) {
    const dockFile = media?.[MEDIA_DOCK];
    const dockPath = typeof dockFile === "string" && dockFile ? dockFile : undefined;
    cards.push({
      mediaId: MEDIA_DOCK,
      title: t("emu.media.cartridge.title"),
      fileName: dockPath ? mediaFileName(dockPath) : undefined,
      fullPath: dockPath,
      emptyText: t("emu.media.cartridge.empty")
    });
  }
  return cards;
}

/**
 * A Commodore machine's Datasette card (step 7m of `dev/plans/commodore/IDE_INTEGRATION.md`): the media store's tape
 * (`c64-tape-menus.ts`), its time and length and the motor lamp; a blank being recorded shows as such.
 */
function datasetteCard(media: MediaState | undefined, tape: CbmTapeStatus): SpectrumMediaCard {
  const tapeFile = media?.[MEDIA_TAPE];
  const tapePath = typeof tapeFile === "string" && tapeFile ? tapeFile : undefined;
  return {
    mediaId: MEDIA_TAPE,
    title: t("emu.media.cbmTape.title"),
    fileName: tapePath ? mediaFileName(tapePath) : tape.recording ? t("emu.media.cbmTape.blank") : undefined,
    fullPath: tapePath,
    emptyText: t("emu.media.tape.empty"),
    motorOn: tape.held && tape.motor,
    motorLamp: tape.held ? tape.motor : undefined,
    counter: !tape.held
      ? undefined
      : tape.recording
        ? tapeTimeText(tape.seconds)
        : t("emu.media.cbmTape.counter", { time: tapeTimeText(tape.seconds), total: tapeTimeText(tape.totalSeconds) })
  };
}

/**
 * A Commodore machine's drive 8 card (step 7k), a 1541: the media store's disk A (`cbm-disk-menus.ts`), the motor, the
 * activity LED and the track under the head.
 */
function drive8Card(media: MediaState | undefined, drive: CbmDriveStatus): SpectrumMediaCard {
  const state = media?.[MEDIA_DISK_A];
  const diskPath =
    state && typeof state === "object" && typeof state.diskFile === "string" && state.diskFile
      ? (state.diskFile as string)
      : undefined;
  return {
    mediaId: MEDIA_DISK_A,
    title: t("emu.media.cbmDrive.title", { device: 8 }),
    driveLetter: "8",
    fileName: diskPath ? mediaFileName(diskPath) : undefined,
    fullPath: diskPath,
    emptyText: drive.attached ? t("emu.media.drive.empty") : t("emu.media.cbmDrive.off"),
    writeProtected: diskPath ? !!state.writeProtected : undefined,
    motorOn: drive.attached && drive.motor,
    led: drive.attached && drive.led,
    track: drive.attached ? cbmTrackText(drive.halfTrack) : undefined
  };
}

/**
 * Describes the C64's media strip: the Datasette, drive 8, then the expansion port's cartridge (step 7n), the media
 * store's C64 cartridge (`c64-cart-menus.ts`). A model shows only the ports it has (8c): the SX-64 has no Datasette,
 * the C64GS neither a Datasette nor drive 8.
 */
export function describeC64Media(
  media: MediaState | undefined,
  drive: CbmDriveStatus,
  tape: CbmTapeStatus,
  modelId?: string
): SpectrumMediaCard[] {
  const profile = c64ProfileOf(modelId);
  return [
    ...(profile.datasette ? [datasetteCard(media, tape)] : []),
    ...(profile.iec ? [drive8Card(media, drive)] : []),
    cartridgeCard(media, MEDIA_C64_CARTRIDGE)
  ];
}

/** The cartridge in a Commodore's expansion port, the media store's `mediaId` */
function cartridgeCard(media: MediaState | undefined, mediaId: string): SpectrumMediaCard {
  const cartFile = media?.[mediaId];
  const cartPath = typeof cartFile === "string" && cartFile ? cartFile : undefined;
  return {
    mediaId,
    title: t("emu.media.cartridge.title"),
    fileName: cartPath ? mediaFileName(cartPath) : undefined,
    fullPath: cartPath,
    emptyText: t("emu.media.cartridge.empty")
  };
}

/** Describes the VIC-20's media strip, as the C64's: the Datasette, drive 8, the cartridge (`dev/plans/commodore/VIC20.md`) */
export function describeVic20Media(media: MediaState | undefined, drive: CbmDriveStatus, tape: CbmTapeStatus): SpectrumMediaCard[] {
  return [datasetteCard(media, tape), drive8Card(media, drive), cartridgeCard(media, MEDIA_VIC20_CARTRIDGE)];
}
