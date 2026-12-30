import fs from "fs";
import os from "os";
import path from "path";
import { describe, expect, it } from "vitest";

import { build, Ca65Compiler } from "@main/ca65-integration/Ca65Compiler";
import { C64_CA65_TARGET, ca65TargetOf } from "@main/ca65-integration/ca65-target";
import { cc65BuildOutput } from "@main/ca65-integration/cc65-debug-info";
import { resolveCc65Folder } from "@main/ca65-integration/cc65-resolver";
import { MC_VIC20_RAM, MI_VIC20 } from "@common/machines/constants";
import type { AppState } from "@common/state/AppState";
import { readViceLabels } from "@common/commodore/viceLabels";

/*
 * Klive's ca65/ld65 build (`dev/plans/commodore/IDE_INTEGRATION.md` step 7o, D-7.18) with an installed cc65: the
 * fixtures built as the IDE builds them give what the committed fixtures give, and a failing build reports cc65's
 * messages. Local only: skipped where no cc65 is found (CI never installs one).
 */

const folder = resolveCc65Folder(undefined);
const FIXTURES = path.join(__dirname, "fixtures");

async function buildFixture(name: string, config?: string, target = C64_CA65_TARGET) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "klive-ca65-test-"));
  try {
    return (await build(folder as string, path.join(FIXTURES, name, "main.s"), target, config, work)) as any;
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

  it.each([["vic20-1001", 0], ["vic20-0401", 1], ["vic20-1201", 2]])("builds %s for the VIC-20 as the committed fixture says", async (name, ram) => {
    const out = await buildFixture(name, undefined, ca65TargetOf(MI_VIC20, { [MC_VIC20_RAM]: ram }));
    const expected = committed(name);
    expect(out.errors).toEqual([]);
    expect(out.modelType).toBe(102);
    expect(out.segments).toEqual(expected.segments);
    expect(out.sourceMap).toEqual(expected.sourceMap);
    expect(out.symbols).toEqual(expected.symbols);
  });

  it.each([[0, 0x1001], [1, 0x0401], [2, 0x1201]])("builds the VIC-20's template for the project's machine: RAM blocks %i, at %i", async (ram, start) => {
    const compiler = new Ca65Compiler();
    compiler.setAppState({ emulatorState: { machineId: MI_VIC20, config: { [MC_VIC20_RAM]: ram } } } as unknown as AppState);
    const out = (await compiler.compileFile(path.join(__dirname, "../../src/public/project-templates/vic20/ca65/code/main.s"))) as any;
    expect(out.errors).toEqual([]);
    expect(out.segments[0].startAddress).toBe(start);
    // --- Its message prints as capitals
    const bytes = out.segments.flatMap((segment: any) => [...segment.emittedCode]);
    expect(String.fromCharCode(...bytes)).toContain("WELCOME TO KLIVE IDE\rON THE VIC-20\r");
  });

  it("builds the ca65 New Project template: a PRG at $0801, its first instruction on its own line", async () => {
    const template = path.join(__dirname, "../../src/public/project-templates/c64/ca65/code/main.s");
    const work = fs.mkdtempSync(path.join(os.tmpdir(), "klive-ca65-test-"));
    try {
      const out = (await build(folder as string, template, C64_CA65_TARGET, undefined, work)) as any;
      expect(out.errors).toEqual([]);
      expect(out.segments[0].startAddress).toBe(0x0801);
      const startLine = fs.readFileSync(template, "utf8").split("\n").findIndex((l) => /^start:/.test(l)) + 1;
      const mapped = Object.values(out.sourceMap as Record<string, { line: number }>).map((m) => m.line);
      expect(mapped.some((line) => line >= startLine)).toBe(true);
      expect(out.symbols["start"]).toMatchObject({ value: { _value: 0x0801 } });
      // --- Its message prints as capitals: PETSCII $41-$5A, never the graphics characters at $C1-$DA
      const memory = new Map<number, number>();
      for (const segment of out.segments) segment.emittedCode.forEach((b: number, i: number) => memory.set(segment.startAddress + i, b));
      const bytes: number[] = [];
      for (let a = out.symbols["message"].value._value; memory.get(a); a++) bytes.push(memory.get(a)!);
      expect(String.fromCharCode(...bytes)).toBe("WELCOME TO KLIVE IDE\rON THE COMMODORE 64\r");
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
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
