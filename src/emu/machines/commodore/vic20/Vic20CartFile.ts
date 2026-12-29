import { chipPackets, CRT_NORMAL, writeCrt } from "../CrtFile";

/*
 * VIC-20 cartridge files (`dev/plans/commodore/VIC20.md` step 9i, D-9.4; the hardware is `dev/research/commodore/VIC20.md`
 * §3.5): generic ROMs in BLK1, 2, 3 and 5. A file is a `.crt` of the VIC-20's kind (the C64's layout under another signature),
 * a raw image whose name carries the address, or a `.prg` whose first two bytes are the address of a block's ROM.
 */

const CRT_SIGNATURE = "VIC20 CARTRIDGE ";
/** The blocks in the core's order (`vic20CartRomPtr`), with their `VIC20_RAM_*` bits */
const BLOCKS = [
  { start: 0x2000, bit: 0x02 },
  { start: 0x4000, bit: 0x04 },
  { start: 0x6000, bit: 0x08 },
  { start: 0xa000, bit: 0x10 }
] as const;
const BLOCK_SIZE = 0x2000;
/** Where cartridge ROMs start, and so what a file may name (VICE's manual, "generic cartridge") */
const STARTS = [0x2000, 0x3000, 0x4000, 0x5000, 0x6000, 0x7000, 0xa000, 0xb000];

export type Vic20CartChip = { address: number; data: Uint8Array };
export type Vic20CartImage = { name: string; chips: Vic20CartChip[] };

/** Why a file is not a cartridge the VIC-20 can run */
export type Vic20CartProblem = {
  problem: "notCrt" | "c64Crt" | "truncated" | "unsupported" | "empty" | "address" | "rawSize";
  /** The hardware type of an unsupported cartridge */
  hardwareType?: number;
};

export function isVic20CartProblem(value: unknown): value is Vic20CartProblem {
  return !!value && typeof value === "object" && "problem" in value;
}

/** Reads a cartridge file by its extension; a chip outside the cartridge blocks is a problem */
export function readVic20Cartridge(bytes: Uint8Array, file: string): Vic20CartImage | Vic20CartProblem {
  const base = file.replace(/^.*[\\/]/, "");
  const name = base.replace(/\.[^.]*$/, "");
  const image = /\.crt$/i.test(base)
    ? readVic20Crt(bytes)
    : /\.prg$/i.test(base)
      ? prgCartridge(bytes, name)
      : rawVic20Cartridge(bytes, name, addressInName(base));
  if (isVic20CartProblem(image)) return image;
  return image.chips.every((chip) => fits(chip)) ? image : { problem: "address" };
}

function readVic20Crt(bytes: Uint8Array): Vic20CartImage | Vic20CartProblem {
  const signature = String.fromCharCode(...bytes.subarray(0, 16));
  if (signature === "C64 CARTRIDGE   ") return { problem: "c64Crt" };
  if (bytes.length < 0x40 || signature !== CRT_SIGNATURE) return { problem: "notCrt" };
  const hardwareType = (bytes[0x16] << 8) | bytes[0x17];
  if (hardwareType !== 0) return { problem: "unsupported", hardwareType };
  const chips = chipPackets(bytes);
  if (!chips) return { problem: "truncated" };
  if (!chips.length) return { problem: "empty" };
  const name = String.fromCharCode(...bytes.subarray(0x20, 0x40)).replace(/\0.*$/s, "").trim();
  return { name, chips: chips.map(({ address, data }) => ({ address, data })) };
}

/** A cartridge as a `.crt` of the VIC-20's kind, which VICE's CRT format has from version 2 */
export function writeVic20Crt(image: Vic20CartImage): Uint8Array {
  const chips = image.chips.map(({ address, data }) => ({ chipType: 0, bank: 0, address, data }));
  return writeCrt({ hardwareType: CRT_NORMAL, exrom: 0, game: 0, name: image.name, chips }, CRT_SIGNATURE, 0x0200);
}

/** A program file whose load address is where the ROM lies */
function prgCartridge(bytes: Uint8Array, name: string): Vic20CartImage | Vic20CartProblem {
  if (bytes.length < 3) return { problem: "empty" };
  return { name, chips: [{ address: bytes[0] | (bytes[1] << 8), data: bytes.slice(2) }] };
}

/**
 * A raw ROM image: 2K, 4K or 8K at the address its name gives, else at $A000. A 16K image is two blocks one after the other
 * (BLK3 and BLK5 follow each other here) from the address its name gives, else from $2000; but a half with the autostart
 * signature is the one at $A000, wherever it lies in the file, and the name gives the other's address.
 */
function rawVic20Cartridge(bytes: Uint8Array, name: string, named: number | undefined): Vic20CartImage | Vic20CartProblem {
  // --- A dump can carry its load address
  const data = [0x800, 0x1000, 0x2000, 0x4000].includes(bytes.length - 2) ? bytes.slice(2) : bytes.slice();
  if (data.length !== 0x4000) {
    return [0x800, 0x1000, 0x2000].includes(data.length) ? { name, chips: [{ address: named ?? 0xa000, data }] } : { problem: "rawSize" };
  }
  const halves = [data.subarray(0, BLOCK_SIZE), data.subarray(BLOCK_SIZE)];
  const auto = halves.findIndex(vic20RomStartsItself);
  const first = named === undefined || named === 0xa000 ? 0x2000 : named;
  if (auto >= 0) {
    return { name, chips: [{ address: first, data: halves[1 - auto] }, { address: 0xa000, data: halves[auto] }] };
  }
  const next = BLOCKS[blockOf(first) + 1]?.start ?? 0;
  return { name, chips: [{ address: first, data: halves[0] }, { address: next, data: halves[1] }] };
}

/** The signature the KERNAL looks for at $A004 when it starts: "A0CBM", the letters of CBM with their top bits set */
export const vic20RomStartsItself = (rom: Uint8Array) => [0x41, 0x30, 0xc3, 0xc2, 0xcd].every((value, i) => rom[4 + i] === value);

/** `Game-a000.bin`, `Game [6000].rom` or `Game.20`: the address in a cartridge image's name */
function addressInName(base: string): number | undefined {
  const extension = /\.(20|30|40|50|60|70|a0|b0)$/i.exec(base);
  if (extension) return parseInt(extension[1], 16) << 8;
  const named = [...base.matchAll(/(?:^|[^0-9a-z])\$?([2-7ab]000)(?![0-9a-z])/gi)].pop();
  return named ? parseInt(named[1], 16) : undefined;
}

const blockOf = (address: number) => BLOCKS.findIndex(({ start }) => address >= start && address < start + BLOCK_SIZE);

/** A chip lies in cartridge blocks from its first byte to its last */
function fits({ address, data }: Vic20CartChip): boolean {
  return data.length > 0 && data.length <= 2 * BLOCK_SIZE && STARTS.includes(address) && blockOf(address + data.length - 1) >= 0;
}

/**
 * The ROM as the core takes it (BLK1, 2, 3 and 5, 8K each) and the blocks it holds. A ROM smaller than its block repeats
 * through it, as one whose upper address lines are not decoded does; a chip in the other half replaces the repeat.
 */
export function placeVic20Cartridge(image: Vic20CartImage): { blocks: number; rom: Uint8Array } {
  const rom = new Uint8Array(BLOCKS.length * BLOCK_SIZE).fill(0xff);
  let blocks = 0;
  // --- The part of each chip in one block, and where it starts there
  const parts = image.chips.flatMap(({ address, data }) => {
    const cut = BLOCK_SIZE - (address & (BLOCK_SIZE - 1));
    return [{ address, data: data.subarray(0, cut) }, { address: address + cut, data: data.subarray(cut) }].filter((p) => p.data.length);
  });
  for (const { address, data } of parts) {
    const block = blockOf(address);
    blocks |= BLOCKS[block].bit;
    // --- A file shorter than its chip leaves the chip's rest erased
    const size = [0x800, 0x1000].find((s) => data.length <= s) ?? BLOCK_SIZE;
    const chip = new Uint8Array(size).fill(0xff);
    chip.set(data);
    for (let at = 0; at < BLOCK_SIZE; at += size) rom.set(chip, block * BLOCK_SIZE + at);
  }
  for (const { address, data } of parts) rom.set(data, blockOf(address) * BLOCK_SIZE + (address & (BLOCK_SIZE - 1)));
  return { blocks, rom };
}
