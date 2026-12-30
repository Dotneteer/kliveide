import {
  MI_SCORPION,
  MI_SPECTRUM_128,
  MI_SPECTRUM_3E,
  MI_SPECTRUM_48,
  MI_TIMEX,
  MI_ZX80,
  MI_ZX81
} from "@common/machines/constants";
import { NEXT_ROM_SETS, nextRomAnnotationFile } from "@common/zxnext/romSets";
import { CBM_ROM_FOLDER, CBM_ROMS, type CbmRomRole } from "@common/commodore/cbmRoms";
import type { CpuKind } from "@common/machines/info-types";

/*
 * Which ROM a ROM page is (`dev/patterns/annotations.md`, "ROM Annotations").
 *
 * A partition label names a *slot*, not the ROM in it: the 128K's `R1`, a +3's `R3` and a custom 48K
 * ROM all look alike from the label (T6). What identifies a page is its bytes, and the CRC-32 of
 * them is the key the ROM annotations are found by. The Timex machine identified its ROM this way
 * first (`timexModels.ts`); the checksum lives here now so every machine shares it.
 */

/** The CRC-32 (IEEE) of a ROM image, as eight lower-case hex digits. */
export function romCrc32(bytes: Uint8Array): string {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, "0");
}

/** A ROM page's identity: its CRC-32 and size. */
export type RomPageIdentity = { crc32: string; size: number };

export function romPageIdentity(bytes: Uint8Array): RomPageIdentity {
  return { crc32: romCrc32(bytes), size: bytes.length };
}

/** What a known ROM page holds, which decides the machine-specific decoding of its code. */
export type RomPageKind =
  | "sp48-basic"
  | "sp128-editor"
  | "plus3-editor"
  | "plus3-syntax"
  | "plus3-dos"
  | "zx81"
  | "zx80"
  // --- The HT-1080Z's 12K Level II BASIC ROM ($0000-$2FFF), whose RST $08 takes an inline byte
  | "ht1080z-basic"
  // --- The HT-1080Z's 2K extension ROM, at $3000-$37FF: plain Z80, listed at its own address
  | "ht1080z-ext"
  // --- The Southern Cross monitor (SCM 1.8, $0000-$1FFF): plain Z80; its system call is RST 30h with the
  // --- call number already in C, so nothing follows the restart inline
  | "sc-monitor"
  // --- A TEC-1 monitor (MON-1, 1A, 1B, 2, at $0000; the TEC-1F's SCM 1.8, $0000-$1FFF): plain Z80, nothing
  // --- follows a restart inline
  | "tec1-monitor"
  // --- A TEC-1G ROM chip's 16K quarter (DIAGs; MON3, the user's file), listed at $C000, where the board's ROM
  // --- window shows it: plain Z80. MON3's API call is RST 10h with the call number already in C, so nothing
  // --- follows a restart inline
  | "tec1g-monitor"
  // --- The Videoton TVC's 8K BASIC ROM chips, each listed where BASIC runs it: the low half of the
  // --- SYS bank at $C000, its high half and the EXTH ROM at $E000. Their RST $30 takes an inline byte
  | "tvc-sys-low"
  | "tvc-sys-high"
  | "tvc-exth"
  // --- The Enterprise 64/128's ROMs, each 16K segment listed at $C000 (page 3), where EXOS runs its own
  // --- segments and enters an extension ROM. Their RST 30h is the EXOS call, followed by a function code
  | "ep-exos"
  // --- An EXOS page that carries IS-BASIC code (EXOS 2.1's segment 01h): its RST 10h is IS-BASIC's far
  // --- call, followed by the byte that picks the routine
  | "ep-exos-basic"
  // --- The IS-BASIC cartridge: an extension ROM whose RST 10h is the same call list
  | "ep-basic"
  | "ep-ext"
  // --- The ZX Spectrum Next: NextZXOS's pages (and the alternate ROM's), the DivMMC and Multiface ROMs
  | "next-basic"
  // --- NextZXOS's pages 0-2, each with its own restarts and inline data (`nextzxos-disassembler.ts`)
  | "next-os0"
  | "next-os1"
  | "next-os2"
  // --- The alternate ROM's two pages, which stand in for ROM 0 and ROM 1
  | "next-alt0"
  | "next-alt1"
  | "next-divmmc"
  | "next-multiface"
  // --- The anti-brick core's boot ROM (`bootrom_ab.bin`), extracted from the FPGA core's VHDL
  | "next-boot"
  // --- The Cambridge Z88's OZ ROM banks: RST 20h is followed by the OZ call's one or two bytes, RST 18h
  // --- by the floating-point operation. Each run of code is listed in the segment it runs in
  // --- (`romDecoderFor`'s `segments`), $C000 when the sidecar does not say
  | "z88-oz"
  // --- The SAM Coupé's 32K ROM: ROM0 (page 0) runs at $0000, ROM1 (page 1) at $C000 when LMPR bit 6 is
  // --- set. Their inline data after restarts is decoded by `SamCustomDisassembler` (`romDecoder.ts`)
  | "sam-rom0"
  | "sam-rom1"
  // --- The Commodore 64's 8K BASIC ROM ($A000-$BFFF) and its 8K KERNAL ROMs ($E000-$FFFF), plain 6502
  // --- (`dev/plans/commodore/ROM_ANNOTATIONS.md`)
  | "c64-basic"
  | "c64-kernal"
  // --- The 1541 drive's 16K DOS ROM, run by the drive's own 6502 at $C000-$FFFF
  | "cbm-1541-dos";

/** A known ROM page: its file (relative to `src/public/roms`), what it holds, and its 16K page. */
export type KnownRomPage = {
  file: string;
  kind: RomPageKind;
  /** The 16K page within the file (0 when absent). */
  page?: number;
};

/**
 * The kind of each page of the ZX Spectrum Next's ROM files, by file name: NextZXOS in four 16K pages,
 * its 48K BASIC page (3) decoded as the 48K ROM's with Z80N opcodes (`next-basic`); `enNextLG.rom`
 * differs from `enNextZX.rom` in page 2 only (its other pages are the same bytes, listed once); the
 * alternate ROM's two pages; the 8K DivMMC and Multiface ROMs.
 */
const NEXT_PAGE_KINDS: Readonly<Record<string, readonly (RomPageKind | undefined)[]>> = {
  "enNextZX.rom": ["next-os0", "next-os1", "next-os2", "next-basic"],
  "enNextLG.rom": [undefined, undefined, "next-os2", undefined],
  "enAltZX.rom": ["next-alt0", "next-alt1"],
  "enNxtmmc.rom": ["next-divmmc"],
  "enNextMf.rom": ["next-multiface"],
  "bootrom_ab.bin": ["next-boot"]
};

/**
 * The Next's pages, generated from the ROM set manifest (`dev/ai/zxnext-models.md` D9.3):
 * every page of every set, named by its path (`zxnext/<setId>/enNextZX.rom`). A page whose CRC is
 * already listed (the same bytes in another file or set) keeps its first entry.
 */
function nextRomPages(): Record<string, KnownRomPage> {
  const result: Record<string, KnownRomPage> = {};
  for (const set of Object.values(NEXT_ROM_SETS)) {
    // --- The FPGA ROMs (the anti-brick boot ROM) have their own page CRCs, like the distribution's files
    for (const [file, info] of [...Object.entries(set.files), ...Object.entries(set.fpgaRoms)]) {
      const kinds = NEXT_PAGE_KINDS[file];
      info.pages.forEach((crc, page) => {
        const kind = kinds?.[page];
        if (!kind || result[crc]) return;
        result[crc] = {
          file: nextRomAnnotationFile(set.id, file),
          kind,
          ...(info.pages.length > 1 ? { page } : {})
        };
      });
    }
  }
  return result;
}

/** The kind of a C64 (or 1541) ROM by its role; the character ROM holds no code and has none. */
const CBM_ROLE_KINDS: Readonly<Partial<Record<CbmRomRole, RomPageKind>>> = {
  basic: "c64-basic",
  kernal: "c64-kernal",
  dos: "cbm-1541-dos"
};

/**
 * The Commodore ROMs' pages, generated from their manifest (`cbmRomSets.json`): each file is one page,
 * named by its path (`commodore/c64-kernal-901227-03.rom`). The kinds are the C64's (its BASIC runs at $A000), so
 * a ROM the C64 does not use has no page: the VIC-20's have no annotations yet (VIC20.md, D-9.9).
 */
function cbmRomPages(): Record<string, KnownRomPage> {
  const result: Record<string, KnownRomPage> = {};
  const folder = CBM_ROM_FOLDER.replace(/^roms\//, "");
  for (const rom of Object.values(CBM_ROMS)) {
    const kind = rom.machines.includes("c64") ? CBM_ROLE_KINDS[rom.role] : undefined;
    if (kind && !result[rom.crc32]) result[rom.crc32] = { file: `${folder}/${rom.file}`, kind };
  }
  return result;
}

/**
 * The ROM pages Klive ships, by CRC-32 (`src/public/roms`), each named by its path relative to that
 * folder. Recorded by checksumming the files; the Next's come from its ROM set manifest.
 * `test/annotations/romIdentity.test.ts` and `test/zxnext/romSets.test.ts` keep it in step with them.
 */
export const KNOWN_ROM_PAGES: Readonly<Record<string, KnownRomPage>> = {
  ...nextRomPages(),
  ...cbmRomPages(),
  ddee531f: { file: "sp48.rom", kind: "sp48-basic" },
  e76799d2: { file: "sp128-0.rom", kind: "sp128-editor" },
  b96a36be: { file: "sp128-1.rom", kind: "sp48-basic" },
  "17373da2": { file: "spp3-40-0.rom", kind: "plus3-editor" },
  f1d1d99e: { file: "spp3-40-1.rom", kind: "plus3-syntax" },
  "3dbf351d": { file: "spp3-40-2.rom", kind: "plus3-dos" },
  "04448eaa": { file: "spp3-40-3.rom", kind: "sp48-basic" },
  "30c9f490": { file: "spp3-41-0.rom", kind: "plus3-editor" },
  a7916b3f: { file: "spp3-41-1.rom", kind: "plus3-syntax" },
  c9a0b748: { file: "spp3-41-2.rom", kind: "plus3-dos" },
  b88fd6e3: { file: "spp3-41-3.rom", kind: "sp48-basic" },
  "1f86147a": { file: "spp3-41es-0.rom", kind: "plus3-editor" },
  a8ac4966: { file: "spp3-41es-1.rom", kind: "plus3-syntax" },
  f6bb0296: { file: "spp3-41es-2.rom", kind: "plus3-dos" },
  f6d25389: { file: "spp3-41es-3.rom", kind: "sp48-basic" },
  "7f4a5482": { file: "spp3e-0.rom", kind: "plus3-editor" },
  "5aeb4675": { file: "spp3e-1.rom", kind: "plus3-syntax" },
  "504755cb": { file: "spp3e-2.rom", kind: "plus3-dos" },
  "4b1dd6eb": { file: "zx81.rom", kind: "zx81" },
  "4c7fc597": { file: "zx80.rom", kind: "zx80" },
  // --- The HT-1080Z's BASIC: Series I and II share one image (ht1080z-s2.rom is byte-identical),
  // --- the HT-1080Z/64 has its own; then each model's extension ROM. The character generators hold
  // --- no code and are not paged into the CPU's memory, so they need no kind
  "2bfef8f7": { file: "ht1080z-s1.rom", kind: "ht1080z-basic" },
  "48985a30": { file: "ht1080z-s64.rom", kind: "ht1080z-basic" },
  "2a851e33": { file: "ht1080z-s1-ext.rom", kind: "ht1080z-ext" },
  "07415ac6": { file: "ht1080z-s2-ext.rom", kind: "ht1080z-ext" },
  "fc12bd28": { file: "ht1080z-s64-ext.rom", kind: "ht1080z-ext" },
  // --- The Videoton TVC: BASIC 1.2 (the 64K) and BASIC 2.2 (the 64K+), three 8K chips each
  // --- (`TvcRoms.ts`). The HBF card's VT-DOS ROM has no kind yet: its four 4K pages all run at $C000
  "834ca9be": { file: "tvc12-d4.rom", kind: "tvc-sys-low" },
  "71753d02": { file: "tvc12-d3.rom", kind: "tvc-sys-high" },
  "1cbbeac6": { file: "tvc12-d7.rom", kind: "tvc-exth" },
  "05ac3a34": { file: "tvc22-d6.rom", kind: "tvc-sys-low" },
  ba6ad589: { file: "tvc22-d4.rom", kind: "tvc-sys-high" },
  "05e1c3a8": { file: "tvc22-d7.rom", kind: "tvc-exth" },
  // --- The Enterprise (`EpRoms.ts`): EXOS 2.1 (the 128) and 2.0 (the 64) in segments 00h-01h, the
  // --- IS-BASIC cartridges (segment 04h) and EXDOS 1.3 (segments 20h-21h). Klive's own FILE: ROM is
  // --- assembled from its source and has no annotations
  "2169c49c": { file: "ep-exos21.rom", kind: "ep-exos", page: 0 },
  "9eaf280b": { file: "ep-exos21.rom", kind: "ep-exos-basic", page: 1 },
  "20b29761": { file: "ep-exos20.rom", kind: "ep-exos", page: 0 },
  e4367a35: { file: "ep-exos20.rom", kind: "ep-exos-basic", page: 1 },
  "55f96251": { file: "ep-basic21.rom", kind: "ep-basic" },
  "1228de34": { file: "ep-basic20.rom", kind: "ep-basic" },
  d1e46955: { file: "ep-exdos13.rom", kind: "ep-ext", page: 0 },
  d1333188: { file: "ep-exdos13.rom", kind: "ep-ext", page: 1 },
  // --- The Cambridge Z88's OZ 4.7 (slot 0 build of tag V4.7, `dev/ai/rom-annotations/z88-authoring-guide.md`):
  // --- every bank that holds something. Banks of only $FF are the same bytes in every ROM, so they are
  // --- not listed: their CRC cannot say which ROM they belong to
  "007cedde": { file: "z88v47.rom", kind: "z88-oz", page: 0 },
  "2017da5d": { file: "z88v47.rom", kind: "z88-oz", page: 1 },
  d4e5a522: { file: "z88v47.rom", kind: "z88-oz", page: 2 },
  "2aa311c4": { file: "z88v47.rom", kind: "z88-oz", page: 3 },
  "55151167": { file: "z88v47.rom", kind: "z88-oz", page: 4 },
  "28e683fd": { file: "z88v47.rom", kind: "z88-oz", page: 5 },
  "6f97110f": { file: "z88v47.rom", kind: "z88-oz", page: 6 },
  "7c7f4303": { file: "z88v47.rom", kind: "z88-oz", page: 7 },
  a2e9469c: { file: "z88v47.rom", kind: "z88-oz", page: 8 },
  c0559406: { file: "z88v47.rom", kind: "z88-oz", page: 9 },
  d5330412: { file: "z88v47.rom", kind: "z88-oz", page: 10 },
  "05384d83": { file: "z88v47.rom", kind: "z88-oz", page: 11 },
  fe619c3e: { file: "z88v47.rom", kind: "z88-oz", page: 12 },
  "6979f058": { file: "z88v47.rom", kind: "z88-oz", page: 13 },
  "252d4bba": { file: "z88v47.rom", kind: "z88-oz", page: 16 },
  "6c007aa0": { file: "z88v47.rom", kind: "z88-oz", page: 31 },
  // --- The SAM Coupé's ROM 3.0 and 3.1 (`SamRoms.ts`): 3.1 differs in four bytes, one in each page
  // --- (the version byte at $000F, "PLC" at ROM1's $35F8), so all four pages are distinct
  ebd6bfbb: { file: "sam-rom30.rom", kind: "sam-rom0", page: 0 },
  "2cfb7a83": { file: "sam-rom30.rom", kind: "sam-rom1", page: 1 },
  "9954cf1a": { file: "sam-rom31.rom", kind: "sam-rom0", page: 0 },
  f031aed4: { file: "sam-rom31.rom", kind: "sam-rom1", page: 1 },
  // --- The Southern Cross monitor, SCM 1.8 (`ScRoms.ts`)
  "0b193aba": { file: "sc-scm18.rom", kind: "sc-monitor" },
  // --- The TEC-1's monitors (`Tec1Roms.ts`); the 2732's halves (`tec1-mon1b2.rom`, MON SELECT) are byte for byte
  // --- the MON-2 and MON-1B images, so a TEC-1D's page is known by the same CRCs
  "5d379e6c": { file: "tec1-mon1.rom", kind: "tec1-monitor" },
  b3390c36: { file: "tec1-mon1a.rom", kind: "tec1-monitor" },
  "6088811d": { file: "tec1-mon1b.rom", kind: "tec1-monitor" },
  "082fd7e7": { file: "tec1-mon2.rom", kind: "tec1-monitor" },
  b6d7c191: { file: "tec1-scm18-1f.rom", kind: "tec1-monitor" },
  // --- The TEC-1G's DIAGs (`Tec1gRoms.ts`), run in the ROM window at $C000. MON3 is the user's file, not shipped
  "89f20df0": { file: "tec1g-diags.rom", kind: "tec1g-monitor" }
};

/**
 * The address a page of this kind runs at, when it is not $0000: the HT-1080Z's extension ROM sits
 * at $3000, so its `JP $3005` is a jump to its own offset 5. The ROM annotation tools decode such a
 * page at that address and count offsets and targets from it.
 *
 * The TVC's SYS chips run at $C000 and $E000 once BASIC has paged SYS into page 3. Its first bytes
 * also run at $0000 after a reset (page 0 shows SYS then); a jump there is not counted as the page's.
 *
 * The Enterprise's ROM segments run at $C000: EXOS pages its own segments into page 3 (its reset code
 * jumps from $0000 straight to $C02E), and enters an extension ROM there.
 *
 * A Z88 OZ bank holds code for different segments (bank $0A: EazyLink at $8000, the Filer at $E400);
 * this is its default, segment 3. A sidecar's `segments` say where each run really runs.
 *
 * The SAM Coupé's ROM0 runs at $0000 and its ROM1 at $C000 (`samBankSpace`'s `romBase`).
 *
 * The C64's BASIC runs at $A000 and its KERNAL at $E000; the 1541's DOS at $C000 in the drive.
 *
 * A TEC-1G monitor (DIAGs, MON3) runs in the ROM window at $C000; at reset the shadow also shows its first 2K at
 * $0000, and its reset code jumps from there into $C000. A jump to $0000-$07FF is not counted as the page's.
 */
export function romKindOrigin(kind: RomPageKind | undefined): number {
  switch (kind) {
    case "ht1080z-ext":
      return 0x3000;
    case "tvc-sys-low":
      return 0xc000;
    case "tvc-sys-high":
    case "tvc-exth":
      return 0xe000;
    case "ep-exos":
    case "ep-exos-basic":
    case "ep-basic":
    case "ep-ext":
    case "z88-oz":
    case "sam-rom1":
    case "cbm-1541-dos":
    case "tec1g-monitor":
      return 0xc000;
    case "c64-basic":
      return 0xa000;
    case "c64-kernal":
      return 0xe000;
    default:
      return 0;
  }
}

/** Whether a page of this kind is one of the TVC's, whose `RST $30` is followed by a function code. */
export function romKindIsTvc(kind: RomPageKind | undefined): boolean {
  return kind !== undefined && kind.startsWith("tvc-");
}

/** Whether a page of this kind is the Enterprise's, whose `RST 30h` is followed by an EXOS function code. */
export function romKindIsEnterprise(kind: RomPageKind | undefined): boolean {
  return kind !== undefined && kind.startsWith("ep-");
}

/** Whether a page of this kind holds IS-BASIC code, whose `RST 10h` is followed by the routine's byte. */
export function romKindHasBasicCalls(kind: RomPageKind | undefined): boolean {
  return kind === "ep-exos-basic" || kind === "ep-basic";
}

/** Whether a page of this kind is the Z88's, whose `RST 20h` is an OZ call followed by its code. */
export function romKindIsZ88(kind: RomPageKind | undefined): boolean {
  return kind === "z88-oz";
}

/** Whether a page of this kind is the SAM Coupé's ROM0 or ROM1. */
export function romKindIsSam(kind: RomPageKind | undefined): boolean {
  return kind === "sam-rom0" || kind === "sam-rom1";
}

/**
 * The instruction set a page of this kind is decoded with: the 6502 for the Commodore ROMs, the Z80N on
 * the Next's pages, the Z80 otherwise (and for a page Klive does not know).
 */
export function romKindCpu(kind: RomPageKind | undefined): CpuKind {
  if (kind === "c64-basic" || kind === "c64-kernal" || kind === "cbm-1541-dos") return "m6502";
  return romKindUsesZ80N(kind) ? "z80n" : "z80";
}

/** Whether a page of this kind is the Next's, whose code uses the Z80N's extra opcodes. */
export function romKindUsesZ80N(kind: RomPageKind | undefined): boolean {
  return kind !== undefined && kind.startsWith("next-");
}

/** The kind of a page Klive knows, by its identity. */
export function knownRomPageKind(identity: RomPageIdentity | undefined): RomPageKind | undefined {
  return identity ? KNOWN_ROM_PAGES[identity.crc32]?.kind : undefined;
}

/**
 * The ROM partition that holds the 48K BASIC ROM on each Spectrum, for a page Klive does not know
 * (Q7): a user's custom 48K ROM, a Scorpion ROM set, a TC2048. Its 16K page is byte-bound against
 * the shipped 48K ROM's annotations, and the 48K custom disassembler decodes it.
 */
export function basic48RomPartition(machineId: string | undefined): number | undefined {
  switch (machineId) {
    case MI_SPECTRUM_48:
    case MI_TIMEX:
      return -1;
    case MI_SPECTRUM_128:
    case MI_SCORPION:
      return -2;
    case MI_SPECTRUM_3E:
      return -4;
    default:
      return undefined;
  }
}

/** Whether a ROM partition holds a 48K BASIC ROM: known by its bytes, or by its position (Q7). */
export function isBasic48RomPage(
  machineId: string | undefined,
  partition: number,
  identity: RomPageIdentity | undefined
): boolean {
  const kind = knownRomPageKind(identity);
  if (kind) return kind === "sp48-basic";
  return (
    partition === basic48RomPartition(machineId) &&
    (identity === undefined || identity.size === 0x4000)
  );
}

/** Whether the machine's ROM is the 8K ZX81 ROM (the ZX81, or a ZX80 with the upgrade). */
export function isZx81Rom(machineId: string | undefined, identity: RomPageIdentity | undefined): boolean {
  if (machineId !== MI_ZX81 && machineId !== MI_ZX80) return false;
  const kind = knownRomPageKind(identity);
  return kind ? kind === "zx81" : identity?.size === 0x2000;
}

/** Whether a ZX80's ROM is its own 4K ROM (not the 8K upgrade, which is the ZX81's). */
export function isZx80Rom(machineId: string | undefined, identity: RomPageIdentity | undefined): boolean {
  if (machineId !== MI_ZX80) return false;
  const kind = knownRomPageKind(identity);
  return kind ? kind === "zx80" : identity?.size === 0x1000;
}

/** Where a ROM partition's bytes came from, and what they are (`IAnyMachine.getRomSources`). */
export type RomSource = RomPageIdentity & {
  /** The file it was loaded from: `roms/sp48.rom` (shipped) or an absolute path; absent if unknown. */
  path?: string;
  /** The 16K page within that file. */
  page: number;
  /** The page's bytes, when asked for: byte binding compares them (§5.3). */
  bytes?: Uint8Array;
};

/** Whether a ROM source is one of the ROM files Klive ships (a relative `roms/…` path, subfolders included). */
export function isShippedRomPath(path: string | undefined): boolean {
  return !!path && /^roms[\\/]/.test(path);
}
