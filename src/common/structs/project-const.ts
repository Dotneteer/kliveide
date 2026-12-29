export const KLIVE_PROJECT_ROOT = "KliveProjects";
export const CODE_FOLDER = "code";
export const DISK_FOLDER = "disks";
/** Where a project's new Microdrive cartridges (`.mdr`) go */
export const CARTRIDGE_FOLDER = "cartridges";
export const PROJECT_FILE = "klive.project";
export const BUILD_FILE = "build.ksx";
export const PROJECT_MERGE_FILE = "__$klive.project";
export const LAST_PROJECT_FOLDER = "lastProjectFolder";
export const PROJECT_TEMPLATES = "project-templates";
export const KEY_MAPPINGS = "keymappings";

export const MEDIA_TAPE = "tape";
export const MEDIA_DISK_A = "diskA";
export const MEDIA_DISK_B = "diskB";
/** The ZX Spectrum Next's SD card (card 0); unset is the model's own working copy */
export const MEDIA_SD_CARD = "sdCard";
/**
 * The DivMMC's SD card on the 48K, the 128K and the +2A/+3/+2E/+3E: a slot of its own, so a DivMMC card never becomes
 * the Next's. Unset is an empty slot.
 */
export const MEDIA_DIVMMC_SD_CARD = "divMmcSdCard";
/**
 * The card number the DivMMC passes to the main process's SD card sector API (`readSdCardSector`,
 * `writeSdCardSector`, `getSdCardInfo`): its own slot. 0 and 1 are a ZX Spectrum Next's cards. The
 * machine names its card, so a request never depends on which machine the store thinks is running.
 */
export const SD_CARD_DIVMMC = 2;
/**
 * The TEC-1G's GPIO SD card (`dev/plans/TEC1G_PLAN.md` §13, milestone (g)): a slot of its own and card number 3 for
 * the sector API. Unset is an empty slot.
 */
export const MEDIA_TEC1G_SD_CARD = "tec1gSdCard";
export const SD_CARD_TEC1G = 3;
/** The RC2014's Compact Flash card (`dev/plans/RC2014_PLAN.md` §3.5): an image file, card number 4 for the sector API. Unset is an empty slot */
export const MEDIA_RC2014_CF = "rc2014Cf";
export const SD_CARD_RC2014 = 4;
/** The Z80-MBC2's SD card: a host folder that stands for the card's root (`src/main/mbc2-card.ts`). Unset is an empty slot */
export const MEDIA_MBC2_SD_FOLDER = "mbc2SdFolder";
/**
 * A ZX Spectrum Next's second SD card (card 1), on a model with two card readers (the KS3;
 * `dev/plans/ZXNEXT_KS3_FOLLOWUP_PLAN.md` phase 2). No default image: unset is an empty slot.
 */
export const MEDIA_SD_CARD_2 = "sdCard2";
/** The Timex 2068s' cartridge (`.dck`) in the DOCK */
export const MEDIA_DOCK = "dock";
/** The C64's cartridge (`.crt`, or a raw 8K/16K `.bin`) in its expansion port (`dev/plans/commodore/IDE_INTEGRATION.md` 7n) */
export const MEDIA_C64_CARTRIDGE = "c64Cartridge";
/** The VIC-20's cartridge: its file, as a name the VIC-20 alone uses (`dev/plans/commodore/VIC20.md` step 9i) */
export const MEDIA_VIC20_CARTRIDGE = "vic20Cartridge";
/** The Interface 1's Microdrives 1 and 2 (`.mdr` cartridges; `dev/plans/MICRODRIVE_PLAN.md`) */
export const MEDIA_MICRODRIVE_1 = "microdrive1";
export const MEDIA_MICRODRIVE_2 = "microdrive2";
export const MEDIA_MICRODRIVES = [MEDIA_MICRODRIVE_1, MEDIA_MICRODRIVE_2] as const;

export const LANGUAGE_SETTINGS = "languages";
