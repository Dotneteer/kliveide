import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

import { cc65BuildOutput } from "@main/ca65-integration/cc65-debug-info";

import { createC64Session } from "../harness/c64";

/*
 * A ca65/ld65 build runs on the C64 (`dev/plans/commodore/IDE_INTEGRATION.md` step 7o): the committed fixture's
 * segments, as Klive's ca65 build reads them, written into RAM at READY and started with `SYS 2049` print through
 * the KERNAL's CHROUT.
 */

describe("ca65 build on the C64", () => {
  it("the hello fixture prints HELLO", () => {
    const dir = path.join(__dirname, "../ca65/fixtures/hello");
    const { segments } = cc65BuildOutput(
      fs.readFileSync(path.join(dir, "main.dbg"), "utf8"),
      (oname) => new Uint8Array(fs.readFileSync(path.resolve(dir, oname))),
      dir
    );
    const c64 = createC64Session().bootToBasic();
    for (const segment of segments) c64.poke(segment.startAddress, segment.emittedCode);
    c64.typeText("SYS 2049\n");
    c64.runUntil(() => c64.screenText().some((row) => row.startsWith("HELLO")), { maxFrames: 300 }, "HELLO on the screen");
    expect(c64.screenText().some((row) => row.startsWith("READY."))).toBe(true);
  });
});
