import { MemorySectionType } from "@abstractions/MemorySection";
import type { RomDecoder, RomInstruction } from "@common/roms/romAnnotationTools";
import {
  romKindHasBasicCalls,
  romKindIsEnterprise,
  romKindIsSam,
  romKindIsTvc,
  romKindIsZ88,
  romKindCpu,
  romKindOrigin,
  type RomPageKind
} from "@common/roms/romIdentity";

import { MemorySection } from "@renderer/appIde/disassemblers/common-types";
import type { DisassemblerBase } from "@renderer/appIde/disassemblers/disassembler-base";
import { createDisassembler } from "@renderer/appIde/disassemblers/createDisassembler";
import { ZxSpectrum48CustomDisassembler } from "@renderer/appIde/disassemblers/z80-disassembler/zx-spectrum-48-disassembler";
import {
  plus3SyntaxDecoder,
  ZxSpectrum128EditorCustomDisassembler
} from "@renderer/appIde/disassemblers/z80-disassembler/zx-spectrum-128-editor-disassembler";
import { nextZxOsDecoderFor } from "@renderer/appIde/disassemblers/z80-disassembler/nextzxos-disassembler";
import { Zx80CustomDisassembler } from "@renderer/appIde/disassemblers/z80-disassembler/zx80-disassembler";
import { Zx81CustomDisassembler } from "@renderer/appIde/disassemblers/z80-disassembler/zx81-disassembler";
import { Ht1080zCustomDisassembler } from "@renderer/appIde/disassemblers/z80-disassembler/ht1080z-disassembler";
import { TvcCustomDisassembler } from "@renderer/appIde/disassemblers/z80-disassembler/tvc-disassembler";
import {
  EpBasicCustomDisassembler,
  EpCustomDisassembler
} from "@renderer/appIde/disassemblers/z80-disassembler/ep-disassembler";
import { ChainedCustomDisassembler } from "@renderer/appIde/disassemblers/z80-disassembler/rom-gated-disassembler";
import { Z88CustomDisassembler } from "@renderer/appIde/disassemblers/z80-disassembler/z88-custom.disassembler";
import { SamCustomDisassembler } from "@renderer/appIde/disassemblers/z80-disassembler/sam-disassembler";

/**
 * Install the ROM's own decoding on a disassembler: the report code after `RST $08` and the
 * calculator literals after `RST $28` on a 48K BASIC page, the ROM address after `RST $28` on the
 * 128K's and the +3's editor ROMs, the inline words and bytes after NextZXOS's restarts and
 * stub calls on its pages 0-2, the ZX81's equivalents on its ROM, the
 * error code after `RST $08` on the ZX80's 4K ROM, the syntax-check byte after `RST $08` (and the
 * tables the IDE lists as data) on the HT-1080Z's BASIC ROM, the function code after `RST $30` on the
 * TVC's BASIC ROMs, the EXOS function code after `RST 30h` on the Enterprise's ROMs (and IS-BASIC's
 * call byte after `RST 10h` on the pages that hold IS-BASIC), the OZ call after `RST 20h` and the
 * floating-point operation after `RST 18h` on the Z88's OZ banks. Any
 * other Z80 page decodes as plain Z80, and a Commodore page as plain 6502 (it has no inline data the
 * decoder knows of). Shared by the authoring tools and the ROM page documents, so a
 * listing and the level report never disagree about where the code is.
 */
export function prepareRomDisassembler(
  disassembler: DisassemblerBase,
  kind: RomPageKind | undefined
): void {
  // --- The custom disassemblers below decode Z80 restarts; a 6502 page has none of them
  if (romKindCpu(kind) === "m6502") return;
  if (kind === "sp48-basic" || kind === "next-basic") {
    disassembler.setCustomDisassembler(new ZxSpectrum48CustomDisassembler());
  }
  if (kind === "sp128-editor") disassembler.setCustomDisassembler(new ZxSpectrum128EditorCustomDisassembler());
  if (kind === "plus3-syntax") disassembler.setCustomDisassembler(plus3SyntaxDecoder());
  if (kind === "plus3-editor") {
    disassembler.setCustomDisassembler(new ZxSpectrum128EditorCustomDisassembler({ decodeErrorCalls: false, otherRom: "ROM 3" }));
  }
  const nextOs = nextZxOsDecoderFor(kind);
  if (nextOs) disassembler.setCustomDisassembler(nextOs);
  if (kind === "zx81") disassembler.setCustomDisassembler(new Zx81CustomDisassembler());
  if (kind === "zx80") disassembler.setCustomDisassembler(new Zx80CustomDisassembler());
  if (kind === "ht1080z-basic") disassembler.setCustomDisassembler(new Ht1080zCustomDisassembler());
  if (romKindIsTvc(kind)) disassembler.setCustomDisassembler(new TvcCustomDisassembler());
  if (romKindHasBasicCalls(kind)) {
    disassembler.setCustomDisassembler(
      new ChainedCustomDisassembler([new EpCustomDisassembler(), new EpBasicCustomDisassembler()])
    );
  } else if (romKindIsEnterprise(kind)) disassembler.setCustomDisassembler(new EpCustomDisassembler());
  if (romKindIsZ88(kind)) disassembler.setCustomDisassembler(new Z88CustomDisassembler());
  // --- The SAM: RST 08h's byte and RST 28h's calculator stream on both pages; ROM0's RST 30h (at $0000)
  // --- is followed by a ROM1 address, ROM1's (at $C000) by nothing
  if (romKindIsSam(kind)) {
    disassembler.setCustomDisassembler(new SamCustomDisassembler({ rst30HasWord: () => kind === "sam-rom0" }));
  }
}

/**
 * Where a run of a page runs, on a page whose runs do not all share one address (a Z88 OZ bank
 * holds code for several segments): a ROM sidecar's `pages` entry lists `{ start, segment }`, and a
 * run belongs to the last entry at or before its start. OZ places code so that the low 14 bits of its
 * address are its offset in the bank, so the segment alone gives the address. A run stored somewhere
 * other than where it runs also gives its `address`, the address its first byte runs at: OZ's LOWRAM,
 * stored in bank 2 at $0800 and copied to RAM at $0000 at reset.
 */
export type RomPageSegment = { start: number; segment: number; address?: number };

/** The segment entry a run starting at `start` belongs to, and where the next entry starts. */
function romRunEntry(
  segments: readonly RomPageSegment[] | undefined,
  start: number
): { entry?: RomPageSegment; next?: number } {
  let entry: RomPageSegment | undefined;
  let next: number | undefined;
  for (const e of segments ?? []) {
    if (e.start <= start && (entry === undefined || e.start >= entry.start)) entry = e;
  }
  for (const e of segments ?? []) {
    if (entry && e.start > entry.start && (next === undefined || e.start < next)) next = e.start;
  }
  return { entry, next };
}

/**
 * The address the page's offset 0 has for a run starting at `start`: its segment's, else the kind's
 * (`romKindOrigin`). With an `address`, `address - entry.start`, which may be below 0 (LOWRAM).
 */
export function romRunOrigin(
  kind: RomPageKind | undefined,
  segments: readonly RomPageSegment[] | undefined,
  start: number
): number {
  const { entry } = romRunEntry(segments, start);
  if (entry === undefined) return romKindOrigin(kind);
  return entry.address !== undefined ? entry.address - entry.start : (entry.segment & 0x03) * 0x4000;
}

/**
 * A ROM page decoded with Klive's own disassembler, for the ROM annotation tools (§6 of
 * `dev/patterns/annotations.md`: "the ROM bytes themselves, read through Klive's
 * own disassembler"). The ROM's custom decoding runs over the whole page — report codes after
 * `RST $08`, calculator literals after `RST $28` — so they are not taken for code.
 */
export function romDecoderFor(
  kind: RomPageKind | undefined,
  segments?: readonly RomPageSegment[]
): RomDecoder {
  const decode = decoderAtZero(kind);
  if (!segments?.length && !romKindOrigin(kind)) return decode;
  // --- A page that runs above $0000 is decoded at its own address (with its own custom decoding),
  // --- so that its absolute jumps name its own offsets; a target outside the page is not the page's.
  // --- With segments, each run at the address of the segment it starts in. A run with its own
  // --- `address` is not where the rest of the page runs: a target outside the run is not the page's
  return async (bytes, start, end) => {
    const origin = romRunOrigin(kind, segments, start);
    if (!origin) return decode(bytes, start, end);
    const { entry, next } = romRunEntry(segments, start);
    const [low, high] =
      entry?.address !== undefined ? [entry.start, next ?? bytes.length] : [0, bytes.length];
    // --- Offsets below -origin have no address (a LOWRAM run's origin is below 0)
    const skip = Math.max(0, -origin);
    const memory = new Uint8Array(Math.max(0, origin + bytes.length));
    memory.set(bytes.subarray(skip), origin + skip);
    return (await decode(memory, origin + start, origin + end)).map(({ offset, length, target }) => ({
      offset: offset - origin,
      length,
      ...(target !== undefined && target - origin >= low && target - origin < high
        ? { target: target - origin }
        : {})
    }));
  };
}

/** The decoder that lists `bytes` from address 0 with the kind's custom decoding. */
function decoderAtZero(kind: RomPageKind | undefined): RomDecoder {
  return async (bytes, start, end) => {
    const disassembler = createDisassembler(
      romKindCpu(kind),
      [new MemorySection(start, end, MemorySectionType.Disassemble)],
      bytes,
      undefined,
      // --- The Next's pages use the Z80N's extra opcodes; on any other ROM they are not instructions.
      // --- A 6502 ROM's undocumented opcodes are listed as `.defb`: in a ROM's code they mean data
      { allowExtendedSet: romKindCpu(kind) === "z80n", m6502Undocumented: false }
    );
    prepareRomDisassembler(disassembler, kind);
    const output = await disassembler.disassemble(start, end);
    return (output?.outputItems ?? [])
      .filter((item) => !item.isPrefixItem)
      .map((item): RomInstruction => {
        const target = item.branch?.target;
        return {
          offset: item.address,
          length: item.opCodes?.length ?? 1,
          ...(target !== undefined && item.branch?.kind !== "ret" ? { target } : {})
        };
      });
  };
}
