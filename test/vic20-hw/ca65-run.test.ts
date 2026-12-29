import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

import { placeVic20Code, vic20BasicStart } from "@common/commodore/vic20CodePlacement";
import { cc65BuildOutput } from "@main/ca65-integration/cc65-debug-info";

import { createVic20Session } from "../harness/vic20";

/*
 * ca65/ld65 builds run on the VIC-20 (`dev/plans/commodore/VIC20.md` step 9m): each committed fixture, as Klive's ca65 build
 * reads it, goes into RAM at READY on the machine it was linked for, and SYS starts it.
 */

describe("ca65 builds on the VIC-20", () => {
  it.each([["vic20-1001", 0], ["vic20-0401", 1], ["vic20-1201", 2]])("%s prints HELLO", (name, ram) => {
    const dir = path.join(__dirname, "../ca65/fixtures", name);
    const { segments } = cc65BuildOutput(
      fs.readFileSync(path.join(dir, "main.dbg"), "utf8"),
      (oname) => new Uint8Array(fs.readFileSync(path.resolve(dir, oname))),
      dir
    );
    const start = vic20BasicStart(ram);
    expect(placeVic20Code(segments, undefined, ram)).toMatchObject({ entry: start, basicProgram: false });
    const vic = createVic20Session("pal", ram).bootToBasic();
    for (const segment of segments) vic.poke(segment.startAddress, segment.emittedCode);
    vic.typeText(`SYS ${start}\n`);
    vic.runFrames(120);
    const rows = vic.screenText();
    expect(rows.some((row) => row.startsWith("HELLO")), rows.join("\n")).toBe(true);
    expect(rows.filter((row) => row.startsWith("READY."))).toHaveLength(2);
  });
});
