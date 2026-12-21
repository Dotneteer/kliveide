import { describe, expect, it } from "vitest";

import { basicProgramExportFile } from "@common/basic/basicProgramExport";
import { readSinclairListing } from "@common/basic/sinclairListing";
import { TapeFileSystem } from "@common/diskfs/tapefs";
import { Plus3DosFileSystem } from "@common/diskfs/plus3dos";
import { TrdosFileSystem } from "@common/diskfs/trdos";
import { MicrodriveFileSystem } from "@common/diskfs/mdrfs";
import { MC_SP128_TIMING } from "@common/machines/constants";
import { formatOptionsFor } from "@renderer/appIde/dialogs/exportCode/ExportCodeModel";

/*
 * Exporting a Sinclair BASIC build: the program on a tape
 * with its name and autostart line, or on a disk as the file the machine's boot loads; the file
 * systems read it back as the same BASIC program.
 */

const program = Array.from(readSinclairListing('10 PRINT "HELLO"\n20 GO TO 10').program);

describe("Sinclair BASIC export", () => {
  for (const format of ["tap", "tzx"] as const) {
    it(`writes a ${format} with the program, its name and autostart line`, () => {
      const image = basicProgramExportFile(format, { name: "HELLO", bytes: program, autostart: 10 });
      const tape = new TapeFileSystem(image, format);
      expect(tape.list()).toEqual([expect.objectContaining({ name: "HELLO", kind: "basic", start: 10, variablesOffset: program.length })]);
      expect(Array.from(tape.read("HELLO"))).toEqual(program);
    });
  }

  it("leaves the program without an autostart line when it has none", () => {
    const image = basicProgramExportFile("tap", { name: "a-very-long-name", bytes: program });
    expect(new TapeFileSystem(image, "tap").list()[0]).toMatchObject({ name: "a-very-lon" });
    // --- The header's line is 32768 or more: LOAD does not start it (the header block follows its length word)
    expect(image[2 + 14] | (image[2 + 15] << 8)).toBe(0x8000);
  });

  it("puts the program on a disk as the file its boot loads", () => {
    const cases = [
      ["dsk", (image: Uint8Array) => new Plus3DosFileSystem(image), "DISK"],
      ["trd", (image: Uint8Array) => new TrdosFileSystem(image), "boot.B"],
      ["mdr", (image: Uint8Array) => new MicrodriveFileSystem(image), "run"]
    ] as const;
    for (const [format, open, name] of cases) {
      const fs = open(basicProgramExportFile(format, { name: "HELLO", bytes: program, autostart: 10 }));
      expect(fs.list()).toEqual([expect.objectContaining({ name, kind: "basic", start: 10 })]);
      expect(Array.from(fs.read(name)).slice(0, program.length)).toEqual(program);
    }
  });

  it("offers a BASIC build the tape and the machine's disk formats, not hex", () => {
    const values = (machineId: string) => formatOptionsFor(machineId, "sinclairbas").map((o) => o.value);
    expect(values("sp48")).toEqual(["tap", "tzx", "mdr"]);
    expect(values("sp128")).toEqual(["tap", "tzx", "trd", "mdr"]);
    expect(values("spp3e")).toEqual(["tap", "tzx", "dsk"]);
    // --- A Pentagon is a sp128 model that cannot have an Interface 1
    const pentagon = formatOptionsFor("sp128", "sinclairbas", "pentagon", { [MC_SP128_TIMING]: "pentagon" });
    expect(pentagon.map((o) => o.value)).toEqual(["tap", "tzx", "trd"]);
    expect(formatOptionsFor("sp48").map((o) => o.value)).toContain("hex");
  });
});
