import { buildTestRom } from "../commodore/testRom";

/*
 * Klive's own picture tests for the VIC (`dev/plans/commodore/VIC20.md` step 9e): ROMs in the KERNAL's place that write
 * a register at an exact cycle of every line, so the same picture comes every frame and can be compared dot for dot
 * with xvic's (`dev/scripts/vic20-picture-oracle.ts` records those). They find the raster by polling $9004, as any
 * program must, so nothing here depends on where the machine started.
 */

export type VicChip = "pal" | "ntsc";
export const VIC_FRAME = { pal: { cycles: 71, lines: 312 }, ntsc: { cycles: 65, lines: 261 } } as const;

/** A delay routine: `LDX #n; JSR` takes 5n + 13 cycles */
const DELAY = 0xff00;
const DELAY_CODE = [0xca, 0xd0, 0xfd, 0x60]; // DEX; BNE *-1; RTS

/** Code that takes exactly `cycles` cycles and changes X only */
export function wait(cycles: number): number[] {
  const code: number[] = [];
  let left = cycles;
  while (left > 40) {
    let n = Math.min(255, Math.floor((left - 13) / 5));
    if (left - (5 * n + 13) === 1) n--;
    code.push(0xa2, n, 0x20, DELAY & 0xff, DELAY >> 8);
    left -= 5 * n + 13;
  }
  if (left === 1 || left < 0) throw new Error(`no code takes ${cycles} cycles`);
  if (left & 1) {
    code.push(0x24, 0x00); // --- BIT $00
    left -= 3;
  }
  for (; left > 0; left -= 2) code.push(0xea);
  return code;
}

export const lda = (value: number) => [0xa9, value & 0xff];
export const ldy = (value: number) => [0xa0, value & 0xff];
export const sta = (address: number) => [0x8d, address & 0xff, address >> 8];
export const sty = (address: number) => [0x8c, address & 0xff, address >> 8];
export const poke = (address: number, value: number) => [...lda(value), ...sta(address)];

/** Copies `count` bytes (1-256) from `from` to `to` */
const copy = (from: number, to: number, count: number) => [
  0xa2, 0x00, 0xbd, from & 0xff, from >> 8, 0x9d, to & 0xff, to >> 8, 0xe8,
  ...(count === 256 ? [] : [0xe0, count & 0xff]), 0xd0, count === 256 ? 0xf7 : 0xf5
];

/**
 * Finds the raster exactly: the code ends 7 cycles after the first one in which $9004 reads `SYNC_LINE / 2 + 12`. Two
 * lines a turn, and a cycle less while $9004 changes between the turn's two reads, 2 lines less 12 cycles apart: so
 * the first read moves to cycle 11 of its pair of lines, and the second to the last cycle before a change.
 */
const SYNC_LINE = 40;
function sync(chip: VicChip): number[] {
  const { cycles } = VIC_FRAME[chip];
  const value = SYNC_LINE / 2;
  const code = [
    ...lda(value - 1), 0xcd, 0x04, 0x90, 0xd0, 0xfb, // CMP $9004; BNE *-3
    ...lda(value), 0xcd, 0x04, 0x90, 0xd0, 0xfb,
    ...ldy(12), 0xea, 0xea // --- the first LDA below reads 12 to 18 cycles into the pair of lines
  ];
  // --- LDA $9004 (4), wait, CMP $9004 (4), BCS *+2 (3, 2 when it changed), DEY (2), BNE (3)
  const body = [0xad, 0x04, 0x90, ...wait(2 * cycles - 16), 0xcd, 0x04, 0x90, 0xb0, 0x00, 0x88];
  code.push(...body, 0xd0, (256 - body.length - 2) & 0xff);
  return code;
}

/** A frame's writes: `line` as $9004/$9003 read it when the write's cycle is counted from the change of the line */
export type FrameWrite = { line: number; cycle: number; address: number; value: number };

export type Probe = {
  name: string;
  chip: VicChip;
  /** Registers $9000-$900F */
  registers: Record<number, number>;
  /** The matrix's bytes from $1E00 (repeated), the colours' from $9600 (repeated), 256 bytes of characters at $1C00 */
  matrix: number[];
  colors: number[];
  characters?: number[];
  writes: FrameWrite[];
};

const END_OF_CODE = 0xf800;

/** The probe's ROM */
export function probeRom({ chip, registers, matrix, colors, characters, writes }: Probe): Uint8Array {
  const { cycles, lines } = VIC_FRAME[chip];
  const frame = cycles * lines;
  const fill = (values: number[]) => Array.from({ length: 256 }, (_, i) => values[i % values.length]);
  const fillRest = (values: number[]) => Array.from({ length: 256 }, (_, i) => values[(i + 256) % values.length]);
  const code = [
    0x78, 0xd8, 0xa2, 0xff, 0x9a, // SEI; CLD; LDX #$FF; TXS
    // --- $1000-$1DFF: each byte its address's low half, not what the power-on left
    0xa2, 0x00, 0x8a, ...Array.from({ length: 14 }, (_, page) => [0x9d, 0x00, 0x10 + page]).flat(), 0xe8, 0xd0, 256 - 46,
    ...copy(0xf800, 0x1e00, 256), ...copy(0xf900, 0x1f00, 256),
    ...copy(0xfa00, 0x9600, 256), ...copy(0xfb00, 0x9700, 256),
    ...copy(0xfc00, 0x1c00, 256),
    ...Array.from({ length: 16 }, (_, r) => poke(0x9000 + r, registers[r] ?? 0)).flat(),
    ...sync(chip)
  ];
  // --- The sync's last CMP read $9004 in the cycle before it changed; BCS, DEY and the BNE that falls through take
  //     3 + 2 + 2, so the code below starts in cycle 7 of the new line
  const start = 0xe000 + code.length;
  const absolute = (w: FrameWrite) => {
    const at = (w.line - syncedLine(chip)) * cycles + w.cycle;
    return ((at % frame) + frame) % frame;
  };
  const ordered = [...writes].sort((a, b) => absolute(a) - absolute(b));
  const FIRST = 7;
  let at = FIRST;
  for (const w of ordered) {
    // --- LDA # (2) and STA abs (4): the write is the last of the six
    const wantStart = absolute(w) - 5;
    if (wantStart < at) throw new Error(`${w.line}/${w.cycle}: too close to the write before it`);
    code.push(...waitOrNothing(wantStart - at), ...poke(w.address, w.value));
    at = wantStart + 6;
  }
  code.push(...wait(frame + FIRST - at - 3), 0x4c, start & 0xff, start >> 8);
  if (0xe000 + code.length > END_OF_CODE) throw new Error(`the probe needs ${code.length} bytes of code`);
  return buildTestRom(code, {
    extra: [
      { address: 0xf800, bytes: fill(matrix) },
      { address: 0xf900, bytes: fillRest(matrix) },
      { address: 0xfa00, bytes: fill(colors) },
      { address: 0xfb00, bytes: fillRest(colors) },
      { address: 0xfc00, bytes: fill(characters ?? [0]) },
      { address: DELAY, bytes: DELAY_CODE }
    ]
  });
}

const waitOrNothing = (cycles: number) => (cycles === 0 ? [] : wait(cycles));

/** The line the sync ends in: 12 turns of two lines after the one it found */
const syncedLine = (_chip: VicChip) => SYNC_LINE + 2 * 12;
