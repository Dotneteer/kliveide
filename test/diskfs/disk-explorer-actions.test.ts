import { describe, expect, it } from "vitest";

import { Plus3DosFileSystem } from "@common/diskfs/plus3dos";
import { CpmFileSystem } from "@common/diskfs/cpmfs";
import { TrdosFileSystem } from "@common/diskfs/trdos";
import { createBlankDsk } from "@emu/machines/disk/blank-dsk";
import { createBlankTrd } from "@emu/machines/disk/trd/trdImage";
import {
  addHostFiles,
  compactDisk,
  deleteFiles,
  extractFile,
  renameFile,
  type DiskExplorerPorts
} from "@renderer/appIde/DocumentPanels/DiskExplorer/diskExplorerActions";
import { analyzeDiskImage } from "@renderer/appIde/DocumentPanels/DiskExplorer/diskExplorerModel";
import { datedCpmDisk } from "./cpm-fixtures";

/*
 * The Disk Explorer's flows (dev/plans/DISK_IMAGES_AND_FILE_SYSTEMS_PLAN.md, B4) through fake ports: a
 * disk "file" in memory, a machine that may be paused, and the user's answers.
 */

function harness (fileName: string, image: Uint8Array, answers: Partial<DiskExplorerPorts> = {}) {
  const state = {
    file: image,
    paused: 0,
    resumed: 0,
    reloads: 0,
    failures: [] as { code: string }[],
    host: new Map<string, Uint8Array>(),
    reinserted: 0
  };
  const ports: DiskExplorerPorts = {
    beginEdit: async () => {
      state.paused++;
      return { contents: state.file, drive: 0, resume: true };
    },
    commitEdit: async (_p, contents, start) => {
      state.file = contents;
      if (start.drive !== undefined) state.reinserted++;
      if (start.resume) state.resumed++;
    },
    cancelEdit: async (start) => {
      if (start.resume) state.resumed++;
    },
    reload: async () => {
      state.reloads++;
    },
    pickHostFile: async () => undefined,
    readHostFile: async (p) => state.host.get(p)!,
    pickSavePath: async (name) => `/out/${name}`,
    writeHostFile: async (p, c) => {
      state.host.set(p, c);
    },
    confirm: async () => true,
    askName: async () => undefined,
    askCodeStart: async () => 32768,
    reportFailure: (f) => state.failures.push(f),
    ...answers
  };
  return { state, ports, fileName };
}

describe("Disk Explorer actions", () => {
  it("adds host files to a mounted, running disk: paused, written, re-inserted, resumed", async () => {
    const h = harness("/p/game.dsk", createBlankDsk("ss"));
    h.state.host.set("/h/loader.bas", new TextEncoder().encode("10 PRINT 42"));
    h.state.host.set("/h/title.scr", new Uint8Array(6912));
    h.state.host.set("/h/code.bin", new Uint8Array(500));
    expect(await addHostFiles(h.ports, h.fileName, "+3dos", [], ["/h/loader.bas", "/h/title.scr", "/h/code.bin"])).toBe(true);
    expect(h.state).toMatchObject({ paused: 1, resumed: 1, reinserted: 1, reloads: 1 });
    const files = new Plus3DosFileSystem(h.state.file).list();
    expect(files.map((f) => [f.name, f.kind, f.start])).toEqual([
      ["LOADER", "basic", undefined],
      ["TITLE.SCR", "code", 16384],
      ["CODE.BIN", "code", 32768]
    ]);
  });

  it("replaces a file of the same name only when the user agrees", async () => {
    const image = new Plus3DosFileSystem(createBlankDsk("ss"));
    image.write({ name: "CODE.BIN", kind: "code", data: new Uint8Array(10), start: 1 });
    const no = harness("/p/a.dsk", image.image(), { confirm: async () => false });
    no.state.host.set("/h/code.bin", new Uint8Array(20));
    expect(await addHostFiles(no.ports, no.fileName, "+3dos", analyzeDiskImage(no.state.file, no.fileName).files, ["/h/code.bin"])).toBe(false);
    expect(no.state.paused).toBe(0);

    const yes = harness("/p/a.dsk", image.image());
    yes.state.host.set("/h/code.bin", new Uint8Array(20));
    expect(await addHostFiles(yes.ports, yes.fileName, "+3dos", analyzeDiskImage(yes.state.file, yes.fileName).files, ["/h/code.bin"])).toBe(true);
    expect(new Plus3DosFileSystem(yes.state.file).list().map((f) => [f.name, f.size, f.start])).toEqual([["CODE.BIN", 20, 32768]]);
  });

  it("abandons a refused edit and still resumes the machine", async () => {
    const h = harness("/p/full.trd", createBlankTrd({ cylinders: 40, sides: 1 }));
    h.state.host.set("/h/huge.bin", new Uint8Array(200_000));
    expect(await addHostFiles(h.ports, h.fileName, "trdos", [], ["/h/huge.bin"])).toBe(false);
    expect(h.state.failures).toEqual([{ code: "diskFull", args: expect.anything() }]);
    expect(h.state).toMatchObject({ paused: 1, resumed: 1, reloads: 0 });
  });

  it("deletes, renames, compacts and extracts on a TR-DOS disk", async () => {
    const trd = new TrdosFileSystem(createBlankTrd({ cylinders: 80, sides: 2 }));
    trd.write({ name: "one", kind: "code", data: new Uint8Array(600).fill(1), start: 30000 });
    trd.write({ name: "two", kind: "code", data: new Uint8Array(300).fill(2), start: 40000 });
    const h = harness("/p/d.trd", trd.image(), { askName: async () => "second.C" });
    expect(await deleteFiles(h.ports, h.fileName, ["one.C"])).toBe(true);
    expect(await renameFile(h.ports, h.fileName, "two.C")).toBe(true);
    expect(await compactDisk(h.ports, h.fileName)).toBe(true);
    const model = analyzeDiskImage(h.state.file, h.fileName);
    expect(model.files.map((f) => f.name)).toEqual(["second.C"]);
    expect(model.files[0].sectors[0]).toEqual({ trackIndex: 1, sectorIndex: 0 });
    expect(await extractFile(h.ports, h.fileName, h.state.file, model.files[0])).toBe(true);
    expect(h.state.host.get("/out/second.C")).toEqual(new Uint8Array(300).fill(2));
  });

  it("keeps an .scl an .scl", async () => {
    const trd = new TrdosFileSystem(createBlankTrd({ cylinders: 80, sides: 2 }));
    trd.write({ name: "one", kind: "code", data: new Uint8Array(10), start: 30000 });
    const h = harness("/p/d.scl", trd.scl());
    h.state.host.set("/h/two.bin", new Uint8Array(10));
    expect(await addHostFiles(h.ports, h.fileName, "trdos", [], ["/h/two.bin"])).toBe(true);
    expect(String.fromCharCode(...h.state.file.subarray(0, 8))).toBe("SINCLAIR");
    expect(analyzeDiskImage(h.state.file, h.fileName).files.map((f) => f.name)).toEqual(["one.C", "two.C"]);
  });
});

describe("Disk Explorer model", () => {
  it("maps a +3 disk's sectors to their files", () => {
    const fs3 = new Plus3DosFileSystem(createBlankDsk("ss"));
    fs3.write({ name: "game", kind: "code", data: new Uint8Array(3000), start: 32768 });
    const model = analyzeDiskImage(fs3.image(), "a.dsk");
    expect(model).toMatchObject({ kind: "dsk", system: "+3dos", cylinders: 40, sides: 1 });
    const fileSectors = model.tracks.flatMap((t) => t.sectors).filter((s) => s.role.role === "file");
    expect(fileSectors.length).toBe(8);
    expect(model.tracks[0].sectors[0].role).toEqual({ role: "system" });
  });

  it("shows an unformatted disk's layout with the reason it has no files", async () => {
    const { buildDisk } = await import("@emu/machines/disk/disk-builder");
    const { writeDiskData } = await import("@emu/machines/disk/disk-writer");
    const model = analyzeDiskImage(writeDiskData(buildDisk({ cylinders: 2, sides: 1, track: () => "unformatted" })), "u.dsk");
    expect(model.fsError?.code).toBe("unformatted");
    expect(model.tracks.every((t) => t.unformatted)).toBe(true);
  });
});

describe("Disk Explorer on a 1541 disk (D64, IDE_INTEGRATION.md step 7l)", () => {
  it("lays out 35 tracks of 21 to 17 sectors, the BAM, the directory and a file's blocks", async () => {
    const { CbmDosFileSystem, createFormattedD64 } = await import("@common/diskfs/cbmdos");
    const fs = new CbmDosFileSystem(createFormattedD64("DEMO"));
    fs.write({ name: "GAME", kind: "raw", data: new Uint8Array(600), cbmType: "PRG" });
    const model = analyzeDiskImage(fs.image(), "/p/demo.d64");
    expect(model).toMatchObject({ kind: "d64", system: "cbmdos", cylinders: 35, sides: 1 });
    expect(model.tracks.map((t) => t.sectors.length).slice(0, 1)).toEqual([21]);
    expect(model.tracks[34].sectors.length).toBe(17);
    expect(model.tracks[17].sectors[0].role).toEqual({ role: "system" });
    expect(model.tracks[17].sectors[1].role).toEqual({ role: "directory" });
    const fileSectors = model.tracks.flatMap((t) => t.sectors).filter((s) => s.role.role === "file");
    expect(fileSectors.length).toBe(3);
    expect(model.files.map((f) => [f.name, f.cbm?.type])).toEqual([["GAME", "PRG"]]);
  });

  it("adds host files as the File Manager copies them: a .prg under its stem, no code start asked", async () => {
    const { CbmDosFileSystem, createFormattedD64 } = await import("@common/diskfs/cbmdos");
    let asked = 0;
    const h = harness("/p/demo.d64", createFormattedD64("DEMO"), {
      askCodeStart: async () => {
        asked++;
        return 32768;
      }
    });
    h.state.host.set("/h/hello.prg", new Uint8Array([0x01, 0x08, 0x60]));
    h.state.host.set("/h/notes.seq", new Uint8Array([0x41, 0x42]));
    expect(await addHostFiles(h.ports, h.fileName, "cbmdos", [], ["/h/hello.prg", "/h/notes.seq"])).toBe(true);
    expect(asked).toBe(0);
    const fs = new CbmDosFileSystem(h.state.file);
    expect(fs.list().map((f) => [f.name, f.cbm?.type])).toEqual([
      ["HELLO", "PRG"],
      ["NOTES", "SEQ"]
    ]);
    expect(Array.from(fs.read("HELLO"))).toEqual([0x01, 0x08, 0x60]);
  });
});

describe("a Z80-MBC2's CP/M disk", () => {
  it("shows its files, and the disk by 4K blocks", () => {
    const disk = new CpmFileSystem(datedCpmDisk(), "x.dsk");
    disk.write({ name: "A.COM", kind: "raw", data: new Uint8Array(5000).fill(1) });
    const model = analyzeDiskImage(disk.image(), "x.dsk");
    expect([model.kind, model.system, model.cylinders, model.tracks.length]).toEqual(["cpm", "cpm", 512, 64]);
    expect(model.files.map((f) => f.name)).toEqual(["A.COM"]);
    const { trackIndex, sectorIndex } = model.files[0].sectors[1];
    expect(model.tracks[trackIndex].sectors[sectorIndex]).toMatchObject({
      role: { role: "file", file: "A.COM" },
      block: { number: 5, track: 2, sector: 8 }
    });
    expect(model.tracks[0].sectors[0].block).toEqual({ number: undefined, track: 0, sector: 0 });
  });

  it("adds a file without asking for a start, saves one without its user area, and says when the machine is in the way", async () => {
    const h = harness("DS2N01.DSK", datedCpmDisk(), { askCodeStart: async () => { throw new Error("asked"); } });
    h.state.host.set("/x/prog.com", new Uint8Array(10).fill(2));
    expect(await addHostFiles(h.ports, h.fileName, "cpm", [], ["/x/prog.com"])).toBe(true);
    expect(await renameFile({ ...h.ports, askName: async () => "4:PROG.COM" }, h.fileName, "PROG.COM")).toBe(true);
    const [file] = analyzeDiskImage(h.state.file, h.fileName).files;
    expect(file.name).toBe("4:PROG.COM");
    expect(await extractFile(h.ports, h.fileName, h.state.file, file)).toBe(true);
    expect(h.state.host.get("/out/PROG.COM")).toHaveLength(128);
    const refused = { ...h.ports, beginEdit: async () => { throw new Error("FmError: [fm:machineRunning] stop it"); } };
    expect(await deleteFiles(refused, h.fileName, ["4:PROG.COM"])).toBe(false);
    expect(h.state.failures).toEqual([{ code: "machineRunning", args: {} }]);
  });
});
