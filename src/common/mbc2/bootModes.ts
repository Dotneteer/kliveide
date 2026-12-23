/*
 * What IOS keeps in the board's EEPROM (`dev/research/z80-mbc2/README.md` §8, §9), shared by the core's boot menu
 * (`wasm/mbc2/mbc2-boot.c`), Klive's Machine menu and the configuration. The numbers are IOS's.
 */

/** The boot modes in IOS's order; a new board has none, so its menu appears */
export const MBC2_BOOT_MODES = ["basic", "forth", "os", "autoboot", "iload"] as const;
export type Mbc2BootMode = (typeof MBC2_BOOT_MODES)[number];
/** The stored boot mode of a new board */
export const MBC2_NO_BOOT_MODE = 0xff;

/** The Disk Sets' operating systems (RP §6.1); names, so not translated */
export const MBC2_DISK_SET_NAMES = ["CP/M 2.2", "QP/M", "CP/M 3", "UCSD Pascal", "Collapse OS", "Fuzix"] as const;
export const MBC2_DISK_SETS = MBC2_DISK_SET_NAMES.length;

/** A configuration value as IOS's number */
export function bootModeCode(value: unknown): number {
  const index = MBC2_BOOT_MODES.indexOf(value as Mbc2BootMode);
  return index < 0 ? MBC2_NO_BOOT_MODE : index;
}

/** A Disk Set, 0-5; anything else is 0, as IOS has it */
export function diskSetOf(value: unknown): number {
  const set = Number(value ?? 0);
  return Number.isInteger(set) && set >= 0 && set < MBC2_DISK_SETS ? set : 0;
}
