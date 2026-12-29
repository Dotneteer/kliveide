import classnames from "classnames";
import { Icon } from "@renderer/controls/Icon";
import { useSelector } from "@renderer/core/RendererProvider";
import { useMainApi } from "@renderer/core/MainApi";
import { reportMessagingError } from "@renderer/reportError";
import { useT } from "@common/i18n/useT";
import { MC_DISK_SUPPORT, MC_SAM_DRIVES, MC_TVC_HBF, MI_C64, MI_SAM_COUPE, MI_TIMEX, MI_VIC20 } from "@common/machines/constants";
import { decodeCbmDriveStatus } from "@common/commodore/driveStatus";
import { decodeCbmTapeStatus } from "@common/commodore/tapeStatus";
import { MEDIA_C64_CARTRIDGE, MEDIA_DOCK, MEDIA_MICRODRIVES, MEDIA_TAPE, MEDIA_VIC20_CARTRIDGE } from "@common/structs/project-const";
import { hasInterface1 } from "@common/machines/interface1";
import { getTimexModel } from "@emu/machines/timex/timexModels";
import styles from "./SpectrumMediaToolArea.module.scss";
import { describeC64Media, describeSpectrumMedia, describeVic20Media, SpectrumMediaCard } from "./spectrumMedia";

/**
 * The ZX Spectrum 48K/128K/+2E/+3E media strip under the emulator screen: which tape file and,
 * on models with floppy drives, which disk files are in use.
 *
 * It is the Spectrum counterpart of the Z88's slot strip (`Z88ToolArea`) and is shown only while
 * the View menu's "Show Media Information" setting is on (`EmulatorPanel` gates it). Its insert and
 * eject buttons run the Machine menu's own commands in the main process (`selectMediaFile`,
 * `ejectMediaFile`), so the dialogs, confirmations, menus and project all behave the same.
 */
export const SpectrumMediaToolArea = () => {
  // --- The cards' titles are translated when described, so a language change re-renders them
  useT();
  const media = useSelector((s) => s.media);
  // --- The Videoton TVC's two drives come with its HBF card; the SAM Coupé has 0-2 internal drives (one
  // --- by default, `MC_SAM_DRIVES`)
  const diskDrives = useSelector((s) =>
    s.emulatorState?.machineId === MI_SAM_COUPE
      ? Number(s.emulatorState?.config?.[MC_SAM_DRIVES] ?? 1)
      : (s.emulatorState?.config?.[MC_DISK_SUPPORT] ?? (s.emulatorState?.config?.[MC_TVC_HBF] === true ? 2 : 0))
  );
  // --- The Timex 2068s' DOCK
  const dock = useSelector(
    (s) => s.emulatorState?.machineId === MI_TIMEX && getTimexModel(s.emulatorState?.config).is2068
  );
  // --- The Interface 1's Microdrives, with their motors
  const interface1 = useSelector((s) =>
    hasInterface1(s.emulatorState?.machineId, s.emulatorState?.modelId, s.emulatorState?.config)
  );
  const motors = useSelector((s) => s.emulatorState?.microdriveMotors ?? 0);
  // --- A Commodore machine's drive 8: its motor, LED and head (step 7k)
  const isC64 = useSelector((s) => s.emulatorState?.machineId === MI_C64);
  const isVic20 = useSelector((s) => s.emulatorState?.machineId === MI_VIC20);
  const modelId = useSelector((s) => s.emulatorState?.modelId);
  const driveStatus = useSelector((s) => s.emulatorState?.driveStatus ?? 0);
  // --- Its Datasette: the key, the motor and the counter (step 7m)
  const tapeStatus = useSelector((s) => s.emulatorState?.tapeStatus ?? 0);
  const cards = isC64
    ? describeC64Media(media, decodeCbmDriveStatus(driveStatus), decodeCbmTapeStatus(tapeStatus), modelId)
    : isVic20
    ? describeVic20Media(media, decodeCbmDriveStatus(driveStatus), decodeCbmTapeStatus(tapeStatus))
    : describeSpectrumMedia(media, diskDrives as number, dock, interface1 ? { motors } : undefined);
  return (
    <div className={styles.mediaTools}>
      {cards.map((card) => (
        <MediaCard key={card.mediaId} card={card} />
      ))}
    </div>
  );
};

const MediaCard = ({ card }: { card: SpectrumMediaCard }) => {
  const t = useT();
  const mainApi = useMainApi();
  const inserted = !!card.fileName;
  const microdrive = (MEDIA_MICRODRIVES as readonly string[]).includes(card.mediaId);
  // --- A cartridge: the Timex DOCK's, or the one in a Commodore's expansion port
  const chip = [MEDIA_DOCK, MEDIA_C64_CARTRIDGE, MEDIA_VIC20_CARTRIDGE].includes(card.mediaId);
  const kind =
    card.mediaId === MEDIA_TAPE ? "tape" : chip || microdrive ? "cartridge" : "disk";
  const iconTitle = card.motorOn
    ? microdrive
      ? t("emu.media.microdrive.running", { drive: card.driveLetter ?? "" })
      : card.motorLamp !== undefined
        ? t("emu.media.cbmTape.motorOn")
        : t("emu.media.cbmDrive.running", { card: card.title })
    : card.title;

  const insert = async () => {
    try {
      await mainApi.selectMediaFile(card.mediaId);
    } catch (err) {
      reportMessagingError(`Inserting a ${kind} failed: ${err}`);
    }
  };
  const eject = async () => {
    try {
      await mainApi.ejectMediaFile(card.mediaId);
    } catch (err) {
      reportMessagingError(`Ejecting the ${kind} failed: ${err}`);
    }
  };

  return (
    <div className={styles.mediaCard}>
      <span className={styles.mediaIcon} title={iconTitle} aria-label={iconTitle}>
        <Icon
          iconName={
            card.mediaId === MEDIA_TAPE
              ? "cassette-tape"
              : chip
                ? "chip"
                : microdrive
                  ? "microdrive"
                  : "floppy"
          }
          width={14}
          height={14}
          fill={card.motorOn ? "--color-display-hilite" : "--color-display"}
        />
        {/* --- The drive letter (or Microdrive number), on the drive cards only */}
        {card.driveLetter && <span className={styles.driveLetter}>{card.driveLetter}</span>}
        {/* --- The Datasette's motor lamp */}
        {card.motorLamp !== undefined && (
          <span
            className={classnames(styles.led, { [styles.ledOn]: card.motorLamp })}
            title={card.motorLamp ? t("emu.media.cbmTape.motorOn") : t("emu.media.cbmTape.motorOff")}
            role="img"
            aria-label={card.motorLamp ? t("emu.media.cbmTape.motorOn") : t("emu.media.cbmTape.motorOff")}
          />
        )}
        {/* --- A Commodore drive's activity LED */}
        {card.led !== undefined && (
          <span
            className={classnames(styles.led, { [styles.ledOn]: card.led })}
            title={card.led ? t("emu.media.cbmDrive.ledOn") : t("emu.media.cbmDrive.ledOff")}
            role="img"
            aria-label={card.led ? t("emu.media.cbmDrive.ledOn") : t("emu.media.cbmDrive.ledOff")}
          />
        )}
      </span>
      {/*
       * Truncated at the *start*: the end of a name (and its extension) is the part that tells
       * files apart. `direction: rtl` puts the ellipsis on the left; the inner `<bdi>` keeps the
       * name itself laid out left to right, so its dots and brackets stay where they belong.
       */}
      <span
        className={classnames(styles.fileName, { [styles.empty]: !inserted })}
        title={card.fullPath ?? card.emptyText}
      >
        <bdi>{card.fileName ?? card.emptyText}</bdi>
      </span>
      {card.track !== undefined && (
        <span className={styles.track} title={t("emu.media.cbmDrive.track")}>
          {t("emu.media.cbmDrive.trackValue", { track: card.track })}
        </span>
      )}
      {card.counter !== undefined && (
        <span className={styles.track} title={t("emu.media.cbmTape.counterTitle")}>
          {card.counter}
        </span>
      )}
      {card.writeProtected && (
        <span className={styles.badge} title={t("emu.media.writeProtected")}>
          <Icon iconName="lock" width={12} height={12} fill="--color-display-hilite" />
        </span>
      )}
      {inserted && (
        <button
          type="button"
          className={styles.button}
          title={t("emu.media.eject.title", { kind })}
          aria-label={t("emu.media.eject.label", { kind, card: card.title })}
          onClick={eject}
        >
          <Icon iconName="@eject" width={14} height={14} />
        </button>
      )}
      <button
        type="button"
        className={styles.button}
        title={inserted ? t("emu.media.change.title", { kind }) : t("emu.media.insert.title", { kind })}
        aria-label={
          inserted
            ? t("emu.media.change.label", { kind, card: card.title })
            : t("emu.media.insert.label", { kind, card: card.title })
        }
        onClick={insert}
      >
        <Icon iconName={inserted ? "@replace" : "@upload"} width={14} height={14} />
      </button>
    </div>
  );
};
