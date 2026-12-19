/**
 * The bundled TEC-1 monitor ROMs (`src/public/roms`, `tec1-roms-readme.txt`): the one place that names them
 * (`dev/plans/TEC1_PLAN.md` §3.5, §5.6). `test/machines/tec1-rom-images.test.ts` checks every image's size
 * and CRC32 against this table. JMON and the utilities ROM are not bundled (D2).
 */

/** The ROM socket a monitor image fits (RP §4, §10) */
export type Tec1RomSocket = "2716" | "2732" | "8k";

/** One image: its resource name (without `.rom`), its size, the CRC32 it was shipped with, and its licence */
export type Tec1RomImage = {
  readonly name: string;
  readonly size: number;
  readonly crc32: number;
  readonly socket: Tec1RomSocket;
  readonly licence: "GPL-3.0" | "MIT";
};

export const TEC1_ROM_2716_SIZE = 0x0800;
export const TEC1_ROM_2732_SIZE = 0x1000;
export const TEC1_ROM_8K_SIZE = 0x2000;

/** MON-1, John Hardy, 1983 (JHL `Mon-1/mon1.bin`; equals MAME's) */
export const TEC1_MON1_ROM: Tec1RomImage = {
  name: "tec1-mon1",
  size: TEC1_ROM_2716_SIZE,
  crc32: 0x5d379e6c,
  socket: "2716",
  licence: "GPL-3.0"
};

/** MON-1A, John Hardy with Ken Stone's sequencer at 05B0h (JHL `Mon-1A/mon1A.bin`) */
export const TEC1_MON1A_ROM: Tec1RomImage = {
  name: "tec1-mon1a",
  size: TEC1_ROM_2716_SIZE,
  crc32: 0xb3390c36,
  socket: "2716",
  licence: "GPL-3.0"
};

/** MON-1B, the first 2K of JHL's 64K dump (`Mon-1B/mon1B.bin`; equals MAME's redump) */
export const TEC1_MON1B_ROM: Tec1RomImage = {
  name: "tec1-mon1b",
  size: TEC1_ROM_2716_SIZE,
  crc32: 0x6088811d,
  socket: "2716",
  licence: "GPL-3.0"
};

/** MON-2, Ken Stone (JHL `Mon-2/mon2.bin`) */
export const TEC1_MON2_ROM: Tec1RomImage = {
  name: "tec1-mon2",
  size: TEC1_ROM_2716_SIZE,
  crc32: 0x082fd7e7,
  socket: "2716",
  licence: "GPL-3.0"
};

/**
 * The 2732 Talking Electronics supplied from issue 14: MON-2 in the lower half, MON-1B in the upper half. A11
 * is the MON SELECT switch: high (the default, pin 21 pulled up) selects MON-1B (TE14 p12).
 */
export const TEC1_MON1B2_ROM: Tec1RomImage = {
  name: "tec1-mon1b2",
  size: TEC1_ROM_2732_SIZE,
  crc32: 0x1c131da0,
  socket: "2732",
  licence: "GPL-3.0"
};

/** SCM 1.8, the TEC-1F build (Craig R. S. Jones, MIT; `SCM18-TEC-1F.bin` at commit 68b5612) */
export const TEC1_SCM18_1F_ROM: Tec1RomImage = {
  name: "tec1-scm18-1f",
  size: TEC1_ROM_8K_SIZE,
  crc32: 0xb6d7c191,
  socket: "8k",
  licence: "MIT"
};

export const TEC1_ROM_IMAGES: readonly Tec1RomImage[] = [
  TEC1_MON1_ROM,
  TEC1_MON1A_ROM,
  TEC1_MON1B_ROM,
  TEC1_MON2_ROM,
  TEC1_MON1B2_ROM,
  TEC1_SCM18_1F_ROM
];
