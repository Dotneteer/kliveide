import { t } from "@common/i18n/i18n";
import { CbmDosFileSystem, createFormattedD64, nameToPetscii, petsciiToName } from "@common/diskfs/cbmdos";

import type { C64Placement } from "./codePlacement";

/*
 * The C64's program files (`dev/plans/commodore/IDE_INTEGRATION.md` §4, step 7l): the PRG a build exports and the
 * D64 Run from disk loads it from, and the program files the emulator opens (`.prg`, `.p00`, `.t64`).
 *
 * - A PRG is the load address (little-endian) and the bytes LOAD writes from there on. A build's segments become one
 *   block from the lowest address to the end of the highest segment, the gaps filled with zeros. LOAD writes
 *   $D000-$DFFF to the I/O chips (the CPU sees I/O there when BASIC runs), not to the RAM under them, which is where
 *   Run's injection writes: a block that reaches that range is refused (the author's decision for 7l).
 * - The program disk is a newly formatted D64 (`createFormattedD64`) with the PRG as its only file, so
 *   `LOAD"*",8,1` loads it at its own address.
 * - `.p00` (PC64): "C64File" and a zero, the C64 name in 16 bytes, a zero and the REL record size, then the PRG.
 * - `.t64` (C64S): a 64-byte header (the signature starts "C64"; the directory's used entries at $24), then 32-byte
 *   entries: the entry type at 0 (1 a normal file), the start and end addresses at 2 and 4, the data's offset at 8,
 *   the name at 16. Many tools wrote a wrong end address, so the data ends at the file's end when the stated end
 *   lies past it. The first normal file is the one loaded.
 */

/** The project setting (`state.projectSettings`) that makes Run and Debug load the build from drive 8 */
export const C64_RUN_FROM_DISK_SETTING = "c64.runFromDisk";

/** Whether the project's settings turn Run from disk on (the store keeps a dotted key as nested objects) */
export function c64RunsFromDisk(projectSettings: Record<string, any> | undefined): boolean {
  const [area, key] = C64_RUN_FROM_DISK_SETTING.split(".");
  return projectSettings?.[area]?.[key] === true;
}

/** The `CodeToInject` option that tells the C64 the build's disk is in drive 8: type `LOAD"*",8,1`, inject nothing */
export const C64_RUN_FROM_DISK_OPTION = "c64RunFromDisk";

/**
 * The project setting that makes Run and Debug build a cartridge, put it into the expansion port and power the
 * machine on. It and Run from disk exclude each other: the menus turn the other off, and this one wins.
 */
export const C64_RUN_AS_CARTRIDGE_SETTING = "c64.runAsCartridge";

/** Whether the project's settings turn Run as cartridge on */
export function c64RunsAsCartridge(projectSettings: Record<string, any> | undefined): boolean {
  const [area, key] = C64_RUN_AS_CARTRIDGE_SETTING.split(".");
  return projectSettings?.[area]?.[key] === true;
}

/**
 * The additional information of a run (`runCodeCommand`) whose build is in the expansion port already: the flow only
 * powers the machine on
 */
export type C64CartridgeRunInfo = { c64Cartridge: true };

/** Whether a run's additional information says the build is in the expansion port */
export function isC64CartridgeRun(info: unknown): info is C64CartridgeRunInfo {
  return !!info && typeof info === "object" && (info as C64CartridgeRunInfo).c64Cartridge === true;
}

/** The end of the file name of a cartridge Run built: a later Run without one takes such a cartridge out */
export const C64_RUN_CARTRIDGE_SUFFIX = "-run.crt";

/** The command Run from disk types before Run's own (`c64RunCommand`) */
export const C64_LOAD_FROM_DISK = 'LOAD"*",8,1\r';

/** Where LOAD writes to the I/O chips instead of RAM */
export const C64_IO_AREA = { from: 0xd000, to: 0xdfff } as const;

/** The longest a program a LOAD can place: from $0002 to $FFFF */
const MAX_PROGRAM_BYTES = 0x10000 - 2;

/** A program file's content: where it loads and its bytes (the PRG without its address) */
export type CbmProgram = { address: number; data: Uint8Array; name?: string };

/** Why a build cannot become a PRG */
export type C64PrgProblem = { code: "ioArea"; from: number; to: number };

const hex = (n: number) => `$${n.toString(16).toUpperCase().padStart(4, "0")}`;

/**
 * The PRG of a placed build: the lowest segment's address, then every byte up to the end of the highest segment
 * @returns the PRG's bytes, or the problem when LOAD would write part of it to the I/O chips
 */
export function c64PrgImage(placement: C64Placement): Uint8Array | C64PrgProblem {
  const from = placement.segments[0].startAddress;
  let end = from;
  for (const s of placement.segments) end = Math.max(end, s.startAddress + s.emittedCode.length);
  end = Math.min(end, 0x10000);
  if (from <= C64_IO_AREA.to && end - 1 >= C64_IO_AREA.from) return { code: "ioArea", from, to: end - 1 };
  const prg = new Uint8Array(2 + end - from);
  prg[0] = from & 0xff;
  prg[1] = from >> 8;
  for (const s of placement.segments) {
    const bytes = Array.from(s.emittedCode).slice(0, 0x10000 - s.startAddress);
    prg.set(bytes, 2 + s.startAddress - from);
  }
  return prg;
}

/** Whether `c64PrgImage` refused the build */
export function isC64PrgProblem(value: Uint8Array | C64PrgProblem): value is C64PrgProblem {
  return !(value instanceof Uint8Array);
}

/** A PRG problem as a sentence in the UI's language */
export function describeC64PrgProblem(problem: C64PrgProblem): string {
  return t("emu.c64.code.ioArea", { from: hex(problem.from), to: hex(problem.to) });
}

/** A file name as a CBM disk holds it: the base name without its extension, PETSCII-fitted, at most 16 characters */
export function c64DiskFileName(name: string): string {
  const base = name.replace(/^.*[\\/]/, "").replace(/\.[^.]*$/, "");
  return petsciiToName(nameToPetscii(base)) || "PROGRAM";
}

/**
 * A newly formatted D64 with one PRG on it, named as the program
 * @param prg The PRG's bytes (its load address first)
 * @param name The file's (and the disk's) name; `c64DiskFileName` fits it
 */
export function c64ProgramDisk(prg: Uint8Array, name: string): Uint8Array {
  const fileName = c64DiskFileName(name);
  const fs = new CbmDosFileSystem(createFormattedD64(fileName));
  fs.write({ name: fileName, kind: "raw", data: prg, cbmType: "PRG" });
  return fs.image();
}

/**
 * Reads a program file the emulator opens
 * @param bytes The file's bytes
 * @param extension `prg`, `p00` (any `pNN`) or `t64`, in any case
 * @returns the program, or why it cannot be loaded (a sentence in the UI's language)
 */
export function readCbmProgram(bytes: Uint8Array, extension: string): CbmProgram | string {
  const ext = extension.toLowerCase().replace(/^\./, "");
  if (ext === "t64") return readT64(bytes);
  if (/^p\d\d$/.test(ext)) {
    const signature = String.fromCharCode(...bytes.subarray(0, 7));
    if (bytes.length < 28 || signature !== "C64File" || bytes[7] !== 0) return t("messages.cbmProgram.notP00");
    const name = trimPetscii(bytes.subarray(8, 24));
    return fromPrg(bytes.subarray(26), name);
  }
  return fromPrg(bytes);
}

function fromPrg(prg: Uint8Array, name?: string): CbmProgram | string {
  if (prg.length < 3) return t("messages.cbmProgram.tooShort");
  const address = prg[0] | (prg[1] << 8);
  if (address < 2) return t("messages.cbmProgram.processorPort", { address: hex(address) });
  const data = prg.slice(2, 2 + Math.min(prg.length - 2, 0x10000 - address, MAX_PROGRAM_BYTES));
  return { address, data, name };
}

function readT64(bytes: Uint8Array): CbmProgram | string {
  if (bytes.length < 64 || String.fromCharCode(...bytes.subarray(0, 3)) !== "C64") return t("messages.cbmProgram.notT64");
  const maxEntries = bytes[0x22] | (bytes[0x23] << 8);
  for (let i = 0; i < Math.max(maxEntries, 1); i++) {
    const at = 64 + i * 32;
    if (at + 32 > bytes.length) break;
    const entry = bytes.subarray(at, at + 32);
    if (entry[0] !== 1) continue;
    const start = entry[2] | (entry[3] << 8);
    const end = entry[4] | (entry[5] << 8);
    const offset = entry[8] | (entry[9] << 8) | (entry[10] << 16) | (entry[11] << 24);
    if (offset >= bytes.length) continue;
    const stated = end > start ? end - start : bytes.length - offset;
    const length = Math.min(stated, bytes.length - offset);
    const prg = new Uint8Array(2 + length);
    prg.set([start & 0xff, start >> 8]);
    prg.set(bytes.subarray(offset, offset + length), 2);
    return fromPrg(prg, trimPetscii(entry.subarray(16, 32)));
  }
  return t("messages.cbmProgram.t64NoProgram");
}

/** A name padded with spaces or $A0, as Klive shows it */
function trimPetscii(bytes: Uint8Array): string | undefined {
  const name = [...bytes];
  while (name.length && (name[name.length - 1] === 0xa0 || name[name.length - 1] === 0x20 || name[name.length - 1] === 0)) {
    name.pop();
  }
  return name.length ? petsciiToName(name) : undefined;
}
