/*
 * A tokenised ZX Spectrum BASIC program put where LOAD puts one (dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md
 * D2, D6, §4.1.1): the bytes from PROG and the system variables that say where the program, its
 * (empty) variables and the edit line end. Run and Inject write this, then type RUN or nothing;
 * Phase 0 proved the 48K, 128 BASIC, 48 BASIC on the 128K and +3 BASIC all accept it, LIST and
 * editing included.
 *
 * The layout after the program: the variables' end mark ($80), then an empty edit line ($0D, $80).
 * K_CUR is on the edit line's ENTER; the workspace and the calculator stack start after it, empty.
 */

/** The system variables the image sets, and the two it reads */
export const BASIC_SYSVARS = {
  VARS: 0x5c4b,
  PROG: 0x5c53,
  E_LINE: 0x5c59,
  K_CUR: 0x5c5b,
  WORKSP: 0x5c61,
  STKBOT: 0x5c63,
  STKEND: 0x5c65,
  RAMTOP: 0x5cb2
} as const;

/** Room left between STKEND and RAMTOP for the machine stack and the ROM's workspace */
export const BASIC_STACK_ROOM = 512;

export type BasicProgramImage = {
  /** Where the bytes go: PROG */
  address: number;
  /** The program, the variables' end mark and the empty edit line */
  bytes: Uint8Array;
  /** The system variables to set, each a 16-bit word */
  words: { address: number; value: number }[];
};

/** A program does not fit below RAMTOP */
export class BasicProgramTooLargeError extends Error {
  constructor (readonly size: number, readonly available: number) {
    super(`The program needs ${size} bytes; ${available} are free below RAMTOP`);
    this.name = "BasicProgramTooLargeError";
  }
}

/**
 * The image of a program
 * @param program The program's lines as the ROM stores them
 * @param prog PROG: where the program starts (23755 with no Interface 1 channels)
 * @param ramtop RAMTOP, the highest address BASIC may use
 */
export function basicProgramImage (program: ArrayLike<number>, prog: number, ramtop = 0xff57): BasicProgramImage {
  const vars = prog + program.length;
  const eLine = vars + 1;
  const worksp = eLine + 2;
  const available = Math.max(0, ramtop - BASIC_STACK_ROOM - prog - 3);
  if (worksp + BASIC_STACK_ROOM > ramtop) throw new BasicProgramTooLargeError(program.length, available);
  const bytes = new Uint8Array(program.length + 3);
  bytes.set(Array.from(program));
  bytes.set([0x80, 0x0d, 0x80], program.length);
  return {
    address: prog,
    bytes,
    words: [
      { address: BASIC_SYSVARS.VARS, value: vars },
      { address: BASIC_SYSVARS.E_LINE, value: eLine },
      { address: BASIC_SYSVARS.K_CUR, value: eLine },
      { address: BASIC_SYSVARS.WORKSP, value: worksp },
      { address: BASIC_SYSVARS.STKBOT, value: worksp },
      { address: BASIC_SYSVARS.STKEND, value: worksp }
    ]
  };
}

/** Memory a program image is written through */
export type BasicImageMemory = {
  peekWord(address: number): number;
  poke(address: number, bytes: number | ArrayLike<number>): unknown;
};

/**
 * Writes a program where LOAD puts one: PROG and RAMTOP are read from the machine
 * @returns The image written
 */
export function installBasicProgram (memory: BasicImageMemory, program: ArrayLike<number>): BasicProgramImage {
  const image = basicProgramImage(program, memory.peekWord(BASIC_SYSVARS.PROG), memory.peekWord(BASIC_SYSVARS.RAMTOP));
  memory.poke(image.address, image.bytes);
  for (const { address, value } of image.words) memory.poke(address, [value & 0xff, value >> 8]);
  return image;
}
