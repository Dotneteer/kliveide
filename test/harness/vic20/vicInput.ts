import { join } from "node:path";

import { buildTestRom, stores, TEST_ROM_BASE } from "../commodore/testRom";
import type { VicChip } from "./vicProbes";

/*
 * The control port as a program sees it (`dev/plans/commodore/VIC20.md` step 9g): a test ROM that keeps reading the port's
 * lines into the zero page, for Klive's core and for xvic (`dev/scripts/vic20-input-oracle.ts`) alike. The pen and the
 * paddles are not in it: a pen line held low latches otherwise on real chips than on xvic (the core's README), and xvic's
 * simulated joystick reads the paddles as 0 where its real one leaves them $FF.
 */

/** The switches as `vic20SetJoystick` takes them */
export const JOY = { up: 1, down: 2, left: 4, right: 8, fire: 16 } as const;

export const XVIC_INPUTS = join(__dirname, "../../vic20-hw/xvic-references/input.json");

/** What the ROM reads: how VIA2's port B is set up (VIA1's port A is always an input), the register, the bits that count */
const READS = [
  { name: "viaOnePins", ddrb: 0x00, orb: 0xff, address: 0x9111, mask: 0x3c },
  { name: "columnsAsInputs", ddrb: 0x00, orb: 0xff, address: 0x9120, mask: 0xff },
  { name: "columnsHigh", ddrb: 0xff, orb: 0xff, address: 0x9120, mask: 0xff },
  { name: "rowsWithColumnsHigh", ddrb: 0xff, orb: 0xff, address: 0x9121, mask: 0xff },
  { name: "columnsLow", ddrb: 0xff, orb: 0x00, address: 0x9120, mask: 0xff },
  { name: "rowsWithColumnsLow", ddrb: 0xff, orb: 0x00, address: 0x9121, mask: 0xff },
  { name: "lineSevenAsInput", ddrb: 0x7f, orb: 0x00, address: 0x9120, mask: 0xff }
] as const;

export type InputReading = Record<(typeof READS)[number]["name"], number>;

/** Where the ROM leaves its reads, one byte each */
export const INPUT_AT = 0x10;
export const INPUT_COUNT = READS.length;

export function inputRom(): Uint8Array {
  const setUp = [0x78, ...stores([0x9113, 0x00], [0x911e, 0x7f], [0x912e, 0x7f], [0x911b, 0], [0x912b, 0])];
  const loop = READS.flatMap(({ ddrb, orb, address }, i) => [
    ...stores([0x9122, ddrb], [0x9120, orb]), 0xad, address & 0xff, address >> 8, 0x85, INPUT_AT + i
  ]);
  const back = TEST_ROM_BASE + setUp.length;
  return buildTestRom([...setUp, ...loop, 0x4c, back & 0xff, back >> 8]);
}

export function inputReading(bytes: Uint8Array): InputReading {
  return Object.fromEntries(READS.map(({ name, mask }, i) => [name, bytes[i] & mask])) as InputReading;
}

/** The cases recorded on xvic: nothing, each switch, and pairs a stick can hold */
export const INPUT_CASES: { name: string; chip: VicChip; switches: number }[] = (["pal", "ntsc"] as const).flatMap((chip) => [
  { name: `released-${chip}`, chip, switches: 0 },
  ...Object.entries(JOY).map(([name, switches]) => ({ name: `${name}-${chip}`, chip, switches })),
  { name: `up-right-fire-${chip}`, chip, switches: JOY.up | JOY.right | JOY.fire },
  { name: `down-left-${chip}`, chip, switches: JOY.down | JOY.left }
]);
