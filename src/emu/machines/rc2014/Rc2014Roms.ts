/**
 * The RC2014's bundled ROM (`src/public/roms/rc2014-roms-readme.txt`): the one place that names it.
 * `test/machines/rc2014-rom-images.test.ts` checks the image against this table. The kits' other chips hold other people's
 * BASIC, CP/M and RomWBW, which Klive does not ship (`dev/plans/RC2014_PLAN.md` D2).
 */
export type Rc2014RomImage = {
  /** The resource name, without `.rom` */
  readonly name: string;
  readonly size: number;
  readonly crc32: number;
};

/** The Small Computer Monitor 1.0, build R1 (Stephen C Cousins; free for non-commercial use, with his notice) */
export const RC2014_MONITOR_ROM: Rc2014RomImage = { name: "rc2014-scm10", size: 0x2000, crc32: 0xe8745176 };
