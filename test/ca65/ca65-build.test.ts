import fs from "fs";
import os from "os";
import path from "path";
import { describe, expect, it } from "vitest";

import { build } from "@main/ca65-integration/Ca65Compiler";
import { cc65BuildOutput } from "@main/ca65-integration/cc65-debug-info";
import { resolveCc65Folder } from "@main/ca65-integration/cc65-resolver";
import { readViceLabels } from "@common/commodore/viceLabels";

/*
 * Klive's ca65/ld65 build (`dev/plans/commodore/IDE_INTEGRATION.md` step 7o, D-7.18) with an installed cc65: the
 * fixtures built as the IDE builds them give what the committed fixtures give, and a failing build reports cc65's
 * messages. Local only: skipped where no cc65 is found (CI never installs one).
 */

const folder = resolveCc65Folder(undefined);
const FIXTURES = path.join(__dirname, "fixtures");

async function buildFixture(name: string, config = "c64-asm.cfg") {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "klive-ca65-test-"));
  try {
    return (await build(folder as string, path.join(FIXTURES, name, "main.s"), config, work)) as any;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

function committed(name: string) {
  const dir = path.join(FIXTURES, name);
  return cc65BuildOutput(
    fs.readFileSync(path.join(dir, "main.dbg"), "utf8"),
    (oname) => new Uint8Array(fs.readFileSync(path.resolve(dir, oname))),
    dir,
    readViceLabels(fs.readFileSync(path.join(dir, "main.lbl"), "utf8"))
  );
}

describe.skipIf(typeof folder !== "string" || !folder)("ca65 build with an installed cc65", () => {
  it.each(["hello", "scopes"])("builds %s as the committed fixture says: segments, lines, symbols", async (name) => {
    const out = await buildFixture(name);
    const expected = committed(name);
    expect(out.errors).toEqual([]);
    expect(out.modelType).toBe(101);
    expect(out.segments).toEqual(expected.segments);
    expect(out.sourceMap).toEqual(expected.sourceMap);
    expect(out.sourceFileList).toEqual(expected.sourceFileList);
    expect(out.symbols).toEqual(expected.symbols);
  });

  it("links with the project's own configuration", async () => {
    const out = await buildFixture("custom-config", path.join(FIXTURES, "custom-config", "raw.cfg"));
    expect(out.segments).toEqual(committed("custom-config").segments);
  });

  it("reports ca65's errors and ld65's, with absolute file names", async () => {
    const asm = await buildFixture("asm-errors");
    expect(asm.segments).toBeUndefined();
    expect(asm.errors.filter((e: any) => !e.isWarning)).toHaveLength(4);
    expect(asm.errors[0]).toMatchObject({ filename: path.join(FIXTURES, "asm-errors", "main.s"), line: 2 });
    const link = await buildFixture("link-errors");
    expect(link.errors.map((e: any) => [e.line, e.message])).toEqual([
      [2, "User warning: linked anyway"],
      [3, "Unresolved external 'ext'"],
      [-1, "1 unresolved external(s) found - cannot create output file"]
    ]);
  });
});
