import { describe, it, expect, vi, beforeEach } from "vitest";

import { MemorySectionType } from "@abstractions/MemorySection";
import { MI_C64, MI_VIC20 } from "@common/machines/constants";
import {
  bankSpaceForAddressSpace,
  c64BankSpace,
  c64Drive8BankSpace
} from "@common/annotations/bankSpace";
import { DRIVE1541_DOS_PARTITION } from "@common/commodore/drive8Space";
import { romPageIdentity, type RomSource } from "@common/roms/romIdentity";
import { MemorySection } from "@renderer/appIde/disassemblers/common-types";
import { createDisassembler } from "@renderer/appIde/disassemblers/createDisassembler";
import { addressSpaceListing } from "@renderer/appIde/annotations/liveAnnotatedDisassembly";
import {
  loadRomPartitions,
  resetRomAnnotationCachesForTests
} from "@renderer/appIde/annotations/romAnnotationLoader";
import {
  getAddressSpaceRomLayersOf,
  getRomLayerPartitions,
  getRomPartitions,
  resetRomLayersForTests,
  setAddressSpaceRomPartitions
} from "@renderer/appIde/annotations/romAnnotations";
import { clearAnnotationSessions } from "@renderer/appIde/annotations/annotationSession";
import type { RomLayer } from "@renderer/appIde/annotations/romLayer";

/*
 * The C64's drive 8 in the Disassembly view (`dev/plans/commodore/ROM_ANNOTATIONS.md` Phase 5): its DOS ROM is
 * reported for the `drive8` address space, kept apart from the computer's ROM partitions, and annotates the drive's
 * listing at $C000-$FFFF through the drive's own bank space. The sidecar here is a fixture, not the shipped one.
 */

const DOS_SIDECAR = "commodore/1541-dos-325302-01-901229-05.rom.dis";

/** A fake DOS image: code at $C000, a subroutine at $C010, a table at $C100 */
function dosImage(): Uint8Array {
  const rom = new Uint8Array(0x4000).fill(0xea); // nop
  rom.set([0xa9, 0x00, 0x20, 0x10, 0xc0, 0x60], 0x0000); // lda #$00 / jsr $c010 / rts
  rom.set([0x60], 0x0010); // rts
  rom.set([0x01, 0x02, 0x03, 0x04], 0x0100);
  return rom;
}

const FIXTURE_SIDECAR = {
  schemaVersion: 3,
  machine: "rom",
  banks: {
    "0": {
      offsetIndex: 0,
      regions: [
        { start: 0x0000, end: 0x00ff, type: "disassemble" },
        { start: 0x0100, end: 0x0103, type: "bytes" },
        { start: 0x0104, end: 0x3fff, type: "disassemble" }
      ],
      localLabels: [
        { name: "DosStart", value: 0x0000 },
        { name: "DosSub", value: 0x0010 },
        { name: "DosTable", value: 0x0100 }
      ],
      lineAnnotations: { "0": { synopsis: "Where the DOS starts", comment: "clear A" } }
    }
  }
};

function layerOf(): RomLayer {
  return {
    kind: "shipped",
    path: `roms/${DOS_SIDECAR}`,
    origin: "ROM: 1541-dos-325302-01-901229-05.rom",
    page: 0,
    annotations: FIXTURE_SIDECAR as RomLayer["annotations"]
  };
}

beforeEach(() => {
  resetRomAnnotationCachesForTests();
  resetRomLayersForTests();
  clearAnnotationSessions();
});

describe("drive 8's bank space", () => {
  it("names $C000-$FFFF as the DOS page and nothing else", () => {
    expect(c64Drive8BankSpace.siteAt(0xc000, undefined)).toEqual({ kind: "rom", partition: DRIVE1541_DOS_PARTITION, offset: 0 });
    expect(c64Drive8BankSpace.siteAt(0xfffc, undefined)).toEqual({ kind: "rom", partition: DRIVE1541_DOS_PARTITION, offset: 0x3ffc });
    // --- RAM, the VIAs, the open bus
    for (const address of [0x0000, 0x0300, 0x07ff, 0x0800, 0x1800, 0x1c00, 0x8000, 0xbfff]) {
      expect(c64Drive8BankSpace.siteAt(address, undefined), address.toString(16)).toBeUndefined();
    }
    expect(c64Drive8BankSpace.romBase?.(DRIVE1541_DOS_PARTITION)).toBe(0xc000);
    expect(c64Drive8BankSpace.isRomPartition?.(DRIVE1541_DOS_PARTITION)).toBe(true);
    expect(c64Drive8BankSpace.ramBanks).toEqual([]);
  });

  it("is the C64's and the VIC-20's drive8 address space's, and no other", () => {
    expect(bankSpaceForAddressSpace(MI_VIC20, "drive8")).toBe(c64Drive8BankSpace);
    expect(bankSpaceForAddressSpace(MI_C64, "drive8")).toBe(c64Drive8BankSpace);
    expect(bankSpaceForAddressSpace(MI_C64, "cpu")).toBeUndefined();
    expect(bankSpaceForAddressSpace("sp48", "drive8")).toBeUndefined();
    // --- The computer's own space is unchanged: the DOS partition is not one of its ROMs
    expect(c64BankSpace.siteAt(0xc000, [undefined, undefined, undefined, undefined, undefined, 1, undefined, 2])).toBeUndefined();
  });
});

describe("drive 8's ROM source", () => {
  function deps(sources: Record<number, RomSource>) {
    const rom = dosImage();
    const crc = romPageIdentity(rom).crc32;
    return {
      emuApi: { getRomSources: vi.fn(async (_withBytes?: boolean, space?: string) => (space === "drive8" ? sources : {})) },
      files: {
        readTextFile: vi.fn(async (path: string) => {
          if (path === "roms/rom-annotations.index.json") return JSON.stringify({ [crc]: { sidecar: DOS_SIDECAR, page: 0 } });
          if (path === `roms/${DOS_SIDECAR}`) return JSON.stringify(FIXTURE_SIDECAR);
          throw new Error("no such file");
        }),
        readBinaryFile: vi.fn(async () => rom),
        resolveKliveHomePath: vi.fn(async (relative: string) => `/home/me/Klive/${relative}`),
        canWriteBeside: vi.fn(async () => false)
      },
      projectService: { readFileContent: vi.fn(async () => { throw new Error("File does not exist"); }) },
      machineId: MI_C64
    };
  }

  it("loads the DOS page's sidecar when asked for the drive8 address space", async () => {
    const rom = dosImage();
    const d = deps({ [DRIVE1541_DOS_PARTITION]: { ...romPageIdentity(rom), page: 0, bytes: rom, path: "roms/commodore/1541-dos-325302-01-901229-05.rom" } });
    const infos = await loadRomPartitions({ ...d, addressSpace: "drive8" } as any);
    expect(d.emuApi.getRomSources).toHaveBeenCalledWith(true, "drive8");
    expect(infos).toHaveLength(1);
    expect(infos[0].partition).toBe(DRIVE1541_DOS_PARTITION);
    expect(infos[0].layers.map((layer) => [layer.kind, layer.path])).toEqual([["shipped", `roms/${DOS_SIDECAR}`]]);

    // --- The computer's own call is unchanged: one argument, and none of the drive's ROMs
    const own = await loadRomPartitions(d as any);
    expect(d.emuApi.getRomSources).toHaveBeenLastCalledWith(true);
    expect(own).toEqual([]);
  });

  it("does nothing while the DOS has no sidecar", async () => {
    const other = new Uint8Array(0x4000).fill(0x42);
    const d = deps({ [DRIVE1541_DOS_PARTITION]: { ...romPageIdentity(other), page: 0, bytes: other } });
    const infos = await loadRomPartitions({ ...d, addressSpace: "drive8" } as any);
    expect(infos[0].layers).toEqual([]);
    setAddressSpaceRomPartitions(new Map([["drive8", infos]]));
    expect(getAddressSpaceRomLayersOf("drive8")).toBeUndefined();
    expect(addressSpaceListing({ space: c64Drive8BankSpace, romLayersOf: getAddressSpaceRomLayersOf("drive8") })).toBeUndefined();
  });

  it("keeps the drive's layers apart from the computer's ROM partitions", async () => {
    const rom = dosImage();
    const d = deps({ [DRIVE1541_DOS_PARTITION]: { ...romPageIdentity(rom), page: 0, bytes: rom } });
    setAddressSpaceRomPartitions(new Map([["drive8", await loadRomPartitions({ ...d, addressSpace: "drive8" } as any)]]));
    expect(getAddressSpaceRomLayersOf("drive8")?.(DRIVE1541_DOS_PARTITION)).toHaveLength(1);
    expect(getAddressSpaceRomLayersOf("cpu")).toBeUndefined();
    expect(getRomPartitions()).toEqual([]);
    expect(getRomLayerPartitions()).toEqual([]);
  });
});

describe("drive 8's annotated listing", () => {
  /** The drive's 64K: the DOS at $C000, and code in RAM at $0300 calling into it */
  function driveMemory(): Uint8Array {
    const memory = new Uint8Array(0x10000);
    memory.set(dosImage(), 0xc000);
    memory.set([0x20, 0x10, 0xc0, 0x60], 0x0300); // jsr $c010 / rts
    return memory;
  }

  async function listing(romLabels = true) {
    const memory = driveMemory();
    const drive = addressSpaceListing({
      space: c64Drive8BankSpace,
      romLayersOf: (partition) => (partition === DRIVE1541_DOS_PARTITION ? [layerOf()] : []),
      romLabels,
      cpu: "m6502"
    });
    const disassembler = createDisassembler(
      "m6502",
      [new MemorySection(0x0000, 0xffff, MemorySectionType.Disassemble)],
      memory,
      undefined,
      { noLabelPrefix: false, operandLabelResolver: drive?.operandLabelResolver }
    );
    const items = (await disassembler.disassemble(0x0000, 0xffff))?.outputItems ?? [];
    const annotated = drive
      ? await drive.annotate({ items, memory, memoryBase: 0, ranges: [[0x0000, 0xffff]], decimalView: false })
      : items;
    return { drive, rows: annotated };
  }

  it("labels the DOS's rows, lists its data region as data and names its operands", async () => {
    const { rows } = await listing();
    const at = (address: number) => rows.find((row) => row.address === address && !row.isPrefixItem);
    expect(at(0xc000)?.formattedLabel).toBe("DosStart");
    expect(at(0xc000)?.labelSource).toBe("rom");
    expect(at(0xc010)?.formattedLabel).toBe("DosSub");
    expect(at(0xc002)?.instruction).toMatch(/jsr\s+DosSub/i);
    expect(at(0xc100)?.formattedLabel).toBe("DosTable");
    expect(at(0xc100)?.instruction).toMatch(/^\.defb/);
    // --- The synopsis and the end-of-line comment, where the C64's view shows them
    const synopsisRow = rows.find((row) => row.address === 0xc000 && row.isPrefixItem);
    expect(JSON.stringify(synopsisRow)).toContain("Where the DOS starts");
    expect(at(0xc000)?.hardComment).toBe("clear A");
    // --- RAM is the plain listing, its operand into the ROM named
    expect(at(0x0300)?.formattedLabel).toBeFalsy();
    expect(at(0x0300)?.instruction).toMatch(/jsr\s+DosSub/i);
  });

  it("honours the ROM labels toggle", async () => {
    const { drive, rows } = await listing(false);
    expect(drive).toBeUndefined();
    const at = (address: number) => rows.find((row) => row.address === address);
    expect(at(0xc000)?.formattedLabel).toBeFalsy();
    expect(at(0xc002)?.instruction).not.toMatch(/DosSub/);
  });
});
