/*
 * C64 cartridge images (`dev/plans/commodore/IDE_INTEGRATION.md` step 7n, D-7.3 and D-7.17; the format is
 * `dev/research/commodore/C64_SYSTEM.md` §5.2): the CRT file (a 64-byte header, then CHIP packets, multi-byte
 * values big-endian), a raw 8K or 16K binary, where the core's cartridge (`c64-cart.c`) wants each chip's bytes,
 * the CRT writer the export uses, and an EasyFlash's written banks put back into its image and its file.
 */

const CRT_SIGNATURE = "C64 CARTRIDGE   ";
const CHIP_SIGNATURE = "CHIP";
const CRT_HEADER_LENGTH = 0x40;
const CHIP_HEADER_LENGTH = 0x10;
export const CART_BANK_SIZE = 0x2000;
/** The banks the core's ROML and ROMH hold (`C64_CART_ROML_BANKS`, `C64_CART_ROMH_BANKS` in `c64-cart.c`) */
export const CART_ROML_BANKS = 128;
export const CART_ROMH_BANKS = 64;

/** The CRT hardware types Klive runs (D-7.3), by their number in the CRT header */
export const CRT_NORMAL = 0;
export const CRT_OCEAN = 5;
export const CRT_MAGIC_DESK = 19;
export const CRT_EASYFLASH = 32;

/** The core's cartridge types (`C64_CART_*` in `c64-cart.c`) */
export const CART_CORE_NONE = 0;
const CORE_TYPES: Record<number, number> = { [CRT_NORMAL]: 1, [CRT_OCEAN]: 2, [CRT_MAGIC_DESK]: 3, [CRT_EASYFLASH]: 4 };

export type CrtChip = {
  /** 0 ROM, 1 RAM, 2 Flash, 3 EEPROM */
  chipType: number;
  bank: number;
  /** The address it is seen at: $8000, $A000 or $E000 (a 4K chip: also $9000, $B000, $F000) */
  address: number;
  data: Uint8Array;
};

export type CrtImage = {
  hardwareType: number;
  /** The lines the cartridge holds at power-on: 0 = low (active), 1 = high */
  exrom: number;
  game: number;
  name: string;
  chips: CrtChip[];
};

/** Why a file is not a cartridge Klive can run */
export type CrtProblem = {
  problem: "notCrt" | "truncated" | "unsupported" | "empty" | "tooBig" | "rawSize";
  /** The hardware type of an unsupported cartridge */
  hardwareType?: number;
};

export function isCrtProblem(value: unknown): value is CrtProblem {
  return !!value && typeof value === "object" && typeof (value as CrtProblem).problem === "string";
}

const be16 = (b: Uint8Array, at: number) => (b[at] << 8) | b[at + 1];
const be32 = (b: Uint8Array, at: number) => ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0;
const text = (b: Uint8Array, at: number, length: number) => String.fromCharCode(...b.subarray(at, at + length));

/** The CHIP packets after a CRT file's header (the VIC-20's files have the same); undefined when one is cut off */
export function chipPackets(bytes: Uint8Array): CrtChip[] | undefined {
  const chips: CrtChip[] = [];
  let at = Math.max(be32(bytes, 0x10), CRT_HEADER_LENGTH);
  while (at + CHIP_HEADER_LENGTH <= bytes.length) {
    if (text(bytes, at, 4) !== CHIP_SIGNATURE) return undefined;
    const packetLength = be32(bytes, at + 4);
    const size = be16(bytes, at + 0x0e);
    if (packetLength < CHIP_HEADER_LENGTH || at + CHIP_HEADER_LENGTH + size > bytes.length) return undefined;
    chips.push({
      chipType: be16(bytes, at + 8),
      bank: be16(bytes, at + 0x0a),
      address: be16(bytes, at + 0x0c),
      data: bytes.slice(at + CHIP_HEADER_LENGTH, at + CHIP_HEADER_LENGTH + size)
    });
    at += packetLength;
  }
  return chips;
}

/** Reads a CRT file: its header and its CHIP packets (a type Klive does not run is a problem) */
export function readCrt(bytes: Uint8Array): CrtImage | CrtProblem {
  if (bytes.length < CRT_HEADER_LENGTH || text(bytes, 0, 16) !== CRT_SIGNATURE) return { problem: "notCrt" };
  const hardwareType = be16(bytes, 0x16);
  if (CORE_TYPES[hardwareType] === undefined) return { problem: "unsupported", hardwareType };
  const name = text(bytes, 0x20, 32).replace(/\0.*$/s, "").trim();
  const chips = chipPackets(bytes);
  if (!chips) return { problem: "truncated" };
  if (chips.length === 0) return { problem: "empty" };
  return { hardwareType, exrom: bytes[0x18] ? 1 : 0, game: bytes[0x19] ? 1 : 0, name, chips };
}

/** A raw binary as a normal cartridge: 8K at $8000 (EXROM low), or 16K at $8000-$BFFF (both low) */
export function rawCartridge(bytes: Uint8Array, name = ""): CrtImage | CrtProblem {
  if (bytes.length !== 0x2000 && bytes.length !== 0x4000) return { problem: "rawSize" };
  return {
    hardwareType: CRT_NORMAL,
    exrom: 0,
    game: bytes.length === 0x4000 ? 0 : 1,
    name,
    chips: [{ chipType: 0, bank: 0, address: 0x8000, data: bytes.slice() }]
  };
}

/** Where the core wants a cartridge: its type, lines and banks, ROML's and ROMH's bytes */
export type CartPlacement = {
  coreType: number;
  exrom: number;
  game: number;
  banks: number;
  romL: Uint8Array;
  romH: Uint8Array;
};

/**
 * Lays a cartridge's chips out as the core reads them (`c64-cart.c`): ROML's banks and ROMH's banks apart; an
 * Ocean cartridge's banks flat in ROML, whatever address a chip names (its ROMH shows the same bank). A 4K chip
 * fills its 8K window twice; a 16K chip at $8000 is ROML and ROMH of its bank.
 */
export function placeCartridge(image: CrtImage, romLBanks: number, romHBanks: number): CartPlacement | CrtProblem {
  const coreType = CORE_TYPES[image.hardwareType];
  if (coreType === undefined) return { problem: "unsupported", hardwareType: image.hardwareType };
  // --- An EasyFlash has all its flash; what the file does not hold is erased
  const blank = image.hardwareType === CRT_EASYFLASH ? 0xff : 0;
  const romL = new Uint8Array(romLBanks * CART_BANK_SIZE).fill(blank);
  const romH = new Uint8Array(romHBanks * CART_BANK_SIZE).fill(blank);
  const flat = image.hardwareType === CRT_OCEAN;
  let banks = 0;
  const put = (rom: Uint8Array, capacity: number, bank: number, data: Uint8Array, offset: number) => {
    if (bank >= capacity) return false;
    const base = bank * CART_BANK_SIZE;
    if (data.length <= 0x1000) {
      // --- A 4K chip: seen twice in its 8K window
      rom.set(data, base + (offset & 0x1000));
      rom.set(data, base + ((offset & 0x1000) ^ 0x1000));
    } else {
      rom.set(data.subarray(0, CART_BANK_SIZE), base);
    }
    banks = Math.max(banks, bank + 1);
    return true;
  };
  for (const chip of image.chips) {
    const offset = chip.address & 0x1fff;
    const high = chip.address >= 0xa000;
    let ok: boolean;
    if (flat) {
      ok = put(romL, romLBanks, chip.bank, chip.data, offset);
    } else if (high) {
      ok = put(romH, romHBanks, chip.bank, chip.data, offset);
    } else {
      ok = put(romL, romLBanks, chip.bank, chip.data.subarray(0, CART_BANK_SIZE), offset);
      if (ok && chip.data.length > CART_BANK_SIZE) ok = put(romH, romHBanks, chip.bank, chip.data.subarray(CART_BANK_SIZE), 0);
    }
    if (!ok) return { problem: "tooBig" };
  }
  return { coreType, exrom: image.exrom, game: image.game, banks, romL, romH };
}

/**
 * A CRT file: the header, then a CHIP packet per chip (ROM chips; the export's are 8K each)
 * @param signature The machine's (`writeVic20Crt` has the VIC-20's)
 */
export function writeCrt(image: CrtImage, signature = CRT_SIGNATURE, version = 0x0100): Uint8Array {
  const length = CRT_HEADER_LENGTH + image.chips.reduce((sum, chip) => sum + CHIP_HEADER_LENGTH + chip.data.length, 0);
  const out = new Uint8Array(length);
  const putText = (at: number, value: string, size: number) => {
    for (let i = 0; i < size; i++) out[at + i] = i < value.length ? value.charCodeAt(i) & 0xff : 0;
  };
  const put16 = (at: number, value: number) => {
    out[at] = (value >> 8) & 0xff;
    out[at + 1] = value & 0xff;
  };
  const put32 = (at: number, value: number) => {
    put16(at, (value >>> 16) & 0xffff);
    put16(at + 2, value & 0xffff);
  };
  putText(0, signature, 16);
  put32(0x10, CRT_HEADER_LENGTH);
  put16(0x14, version);
  put16(0x16, image.hardwareType);
  out[0x18] = image.exrom;
  out[0x19] = image.game;
  putText(0x20, image.name.toUpperCase().slice(0, 32), 32);
  let at = CRT_HEADER_LENGTH;
  for (const chip of image.chips) {
    putText(at, CHIP_SIGNATURE, 4);
    put32(at + 4, CHIP_HEADER_LENGTH + chip.data.length);
    put16(at + 8, chip.chipType);
    put16(at + 0x0a, chip.bank);
    put16(at + 0x0c, chip.address);
    put16(at + 0x0e, chip.data.length);
    out.set(chip.data, at + CHIP_HEADER_LENGTH);
    at += CHIP_HEADER_LENGTH + chip.data.length;
  }
  return out;
}

/**
 * An EasyFlash's written 8K banks (`c64-cart.c`'s dirty banks), by the core's index: the bank, plus 64 for ROMH
 */
export type CartBankChanges = Map<number, Uint8Array>;

/** The index of `CartBankChanges` for a bank of ROML or ROMH */
export const cartBankIndex = (bank: number, high: boolean) => bank + (high ? CART_ROMH_BANKS : 0);

/** The banks a chip packet holds, each with where its 8K start in the packet; none for a chip under 8K */
function wholeBanksOf(bank: number, address: number, size: number): { index: number; offset: number }[] {
  if (size < CART_BANK_SIZE) return [];
  const high = address >= 0xa000;
  const banks = [{ index: cartBankIndex(bank, high), offset: 0 }];
  if (!high && size >= 2 * CART_BANK_SIZE) banks.push({ index: cartBankIndex(bank, true), offset: CART_BANK_SIZE });
  return banks;
}

/** The changed banks no packet of the cartridge holds, as chips to add; a bank left erased needs none */
function newFlashChips(changes: CartBankChanges, held: Set<number>): CrtChip[] {
  return [...changes]
    .filter(([index, data]) => !held.has(index) && data.some((byte) => byte !== 0xff))
    .sort(([a], [b]) => (a % CART_ROMH_BANKS) - (b % CART_ROMH_BANKS) || a - b)
    .map(([index, data]) => ({
      chipType: 2,
      bank: index % CART_ROMH_BANKS,
      address: index >= CART_ROMH_BANKS ? 0xa000 : 0x8000,
      data: data.slice()
    }));
}

/** Whether a chip under 8K lies in a changed bank: the whole bank replaces it */
const isReplacedSmallChip = (changes: CartBankChanges, bank: number, address: number, size: number) =>
  size < CART_BANK_SIZE && changes.has(cartBankIndex(bank, address >= 0xa000));

/** Puts an EasyFlash's written banks into its image, in place: the media store and the machine share the object */
export function applyCartChanges(image: CrtImage, changes: CartBankChanges): void {
  const held = new Set<number>();
  const chips = image.chips.filter((c) => !isReplacedSmallChip(changes, c.bank, c.address, c.data.length));
  for (const chip of chips) {
    for (const { index, offset } of wholeBanksOf(chip.bank, chip.address, chip.data.length)) {
      held.add(index);
      const data = changes.get(index);
      if (data) chip.data.set(data, offset);
    }
  }
  image.chips = [...chips, ...newFlashChips(changes, held)];
}

/**
 * The bytes of an EasyFlash's CRT file with its written banks in: everything else in the file (the header, the name,
 * the packets' order) stays as it was, and a bank the file did not hold is added as a Flash packet
 * @returns undefined when the file is not an EasyFlash CRT
 */
export function updateCrt(bytes: Uint8Array, changes: CartBankChanges): Uint8Array | undefined {
  const image = readCrt(bytes);
  if (isCrtProblem(image) || image.hardwareType !== CRT_EASYFLASH) return undefined;
  const held = new Set<number>();
  const start = Math.max(be32(bytes, 0x10), CRT_HEADER_LENGTH);
  const parts: Uint8Array[] = [bytes.slice(0, start)];
  let at = start;
  while (at + CHIP_HEADER_LENGTH <= bytes.length) {
    const packet = bytes.slice(at, at + be32(bytes, at + 4));
    at += packet.length;
    const bank = be16(packet, 0x0a);
    const address = be16(packet, 0x0c);
    const size = be16(packet, 0x0e);
    if (isReplacedSmallChip(changes, bank, address, size)) continue;
    for (const { index, offset } of wholeBanksOf(bank, address, size)) {
      held.add(index);
      const data = changes.get(index);
      if (data) packet.set(data, CHIP_HEADER_LENGTH + offset);
    }
    parts.push(packet);
  }
  const added = newFlashChips(changes, held);
  if (added.length) parts.push(writeCrt({ ...image, chips: added }).slice(CRT_HEADER_LENGTH));
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let to = 0;
  for (const part of parts) {
    out.set(part, to);
    to += part.length;
  }
  return out;
}
