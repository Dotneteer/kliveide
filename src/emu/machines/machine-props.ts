export const FAST_LOAD = "FastLoad";
export const REWIND_REQUESTED = "RewindRequested";
export const TAPE_SAVER = "TapeSaver";
export const SAVED_TO_TAPE = "SavedToTape";
/** The Enterprise's FILE: device folder (an absolute host path; unset: `FILEIO` in the Klive home folder) */
export const EP_FILEIO_FOLDER = "EpFileIoFolder";
export const TAPE_MODE = "TapeMode";
export const DISK_A_WP = "DiskAWp";
export const DISK_B_WP = "DiskBWp";
export const DISK_A_CHANGES = "DiskAChanges";
/** The C64's EasyFlash banks the program wrote (`CartBankChanges`, `commodore/CrtFile.ts`) */
export const C64_CART_CHANGES = "C64CartChanges";
export const DISK_B_CHANGES = "DiskBChanges";
/** The TR-DOS ROM file's path (the Pentagon's Beta 128), from the `SETTING_EMU_TRDOS_ROM` setting */
export const TRDOS_ROM_FILE = "TrdosRomFile";
/** The DivMMC's esxDOS ROM file's path, from the `SETTING_EMU_ESXDOS_ROM` setting (DISK_IMAGES plan C5) */
export const ESXDOS_ROM_FILE = "EsxDosRomFile";
/** A user Interface 1 ROM file's path, from the `SETTING_EMU_IF1_ROM` setting; absent means the shipped v2 ROM */
export const IF1_ROM_FILE = "If1RomFile";
/** Microdrive 1 / 2's write protection (`dev/plans/MICRODRIVE_PLAN.md` Phase 3) */
export const MICRODRIVE_1_WP = "Microdrive1Wp";
export const MICRODRIVE_2_WP = "Microdrive2Wp";
/** The slots the guest wrote, per drive: `(SectorChanges | undefined)[]`, keyed by slot (543 bytes each) */
export const MICRODRIVE_CHANGES = "MicrodriveChanges";
/** Per drive: the guest wrote a cartridge that is not written back (it came with a Klive state) */
export const MICRODRIVE_UNSAVED = "MicrodriveUnsaved";
/** The TC2048 ROM file's path, from the `SETTING_EMU_TC2048_ROM` setting (`dev/plans/TIMEX_SCORPION_PLAN.md` P5) */
export const TIMEX_ROM_FILE = "TimexRomFile";
/** The TC2068's and TS2068's 24K ROM files, from `SETTING_EMU_TC2068_ROM` / `SETTING_EMU_TS2068_ROM` */
export const TC2068_ROM_FILE = "Tc2068RomFile";
export const TS2068_ROM_FILE = "Ts2068RomFile";
/** The Scorpion ZS-256's 64K ROM file, from `SETTING_EMU_SCORPION_ROM` */
export const SCORPION_ROM_FILE = "ScorpionRomFile";
/** A TR-DOS disk in drive A / B that the guest changed but that is not written back (an `.scl`) */
export const DISK_A_UNSAVED = "DiskAUnsaved";
export const DISK_B_UNSAVED = "DiskBUnsaved";
export const FILE_PROVIDER = "FileProvider";
/**
 * The HT-1080Z's video switches (`dev/plans/HT1080Z_PLAN.md` §6): VIDEO CUT (32 columns), PAGE (the
 * right half of each row in 32 columns) and the CPU-access black dash (D7, on by default)
 */
export const HT_VIDEO_CUT = "HtVideoCut";
export const HT_VIDEO_PAGE = "HtVideoPage";
export const HT_VIDEO_DASH = "HtVideoDash";
/**
 * The Southern Cross's SW1: true for SLOW, an assumed 100 kHz until
 * research question Q1 is answered; false (the default) for FAST, the 4.000 MHz crystal
 */
export const SC_SLOW_CLOCK = "ScSlowClock";
/** The Southern Cross front panel shows what the latches light now, not what the eye has integrated (plan §3.2) */
export const SC_LATCH_VIEW = "ScLatchView";
// --- The TEC-1's front panel shows the latches' state instead of the persisted picture (`TrainerWasmMachine`)
export const TEC1_LATCH_VIEW = "Tec1LatchView";
// --- The 2732's MON SELECT switch: true (A11 high) is the upper half, MON-1B; false is MON-2 (TE14 p12)
export const TEC1_MON_SELECT = "Tec1MonSelect";
// --- The TEC-1G's front panel shows the latches' state instead of the persisted picture (`TrainerWasmMachine`)
export const TEC1G_LATCH_VIEW = "Tec1gLatchView";
/** The ZX Spectrum ULA's late timing and snow effect (`dev/plans/SPECTRUM_ULA_ACCURACY_PLAN.md` Phases 4, 5) */
export const ULA_LATE_TIMING = "UlaLateTiming";
export const ULA_SNOW = "UlaSnow";
// --- The ZX Spectrum Next output the audio stream plays: "jack", "speaker" or "hdmi"
export const NEXT_AUDIO_OUTPUT = "NextAudioOutput";
/**
 * The ZX Spectrum Next's real-time clock (`dev/ai/zxnext-rtc.md`): what it follows
 * ("host" or "emulated"; unset is "emulated"), whether it is kept between sessions (unset is off), the
 * store a kept clock lives in (`NextRtcStore`), and the host clock (`() => number`, `Date.now` unset)
 */
export const NEXT_RTC_CLOCK = "NextRtcClock";
export const NEXT_RTC_KEEP = "NextRtcKeep";
export const NEXT_RTC_STORE = "NextRtcStore";
export const NEXT_RTC_HOST_CLOCK = "NextRtcHostClock";
export const AUDIO_SAMPLE_RATE = "AudioSampleRate";
export const BEEPER_SAMPLES = "BeeperSamples";