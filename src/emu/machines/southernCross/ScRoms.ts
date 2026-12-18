/**
 * The bundled Southern Cross monitor ROM (`src/public/roms`, `sc-roms-readme.txt`): the one place that
 * names it (`dev/plans/SOUTHERN_CROSS_PLAN.md` §5.3). `test/machines/sc-rom-images.test.ts` checks the
 * image's size and CRC32 against this table.
 */

/** One image: its resource name (without `.rom`), its size and the CRC32 it was shipped with */
export type ScRomImage = {
  readonly name: string;
  readonly size: number;
  readonly crc32: number;
};

/** The monitor ROM occupies $0000-$1FFF */
export const SC_ROM_SIZE = 0x2000;

/** Southern Cross Monitor 1.8, the 74C923 build (`SCM18-SC.bin`, Craig R. S. Jones, MIT) */
export const SC_MONITOR_ROM: ScRomImage = { name: "sc-scm18", size: SC_ROM_SIZE, crc32: 0x0b193aba };
