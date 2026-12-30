import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

import { placeVic20Code, vic20BasicStart } from "@common/commodore/vic20CodePlacement";
import { VIC20_RAM_PRESETS } from "@emu/machines/commodore/vic20/vic20MachineInfo";
import { M6502Assembler, M6502AssemblerOptions } from "@main/m6502-compiler/m6502-assembler";

import { createVic20Session, VIC20_MODELS, type Vic20Model } from "../harness/vic20";

/*
 * What the user docs say of the VIC-20 (`docs/content/en/reference/m6502-assembler/vic-20.mdx`,
 * `docs/content/en/guides/machines/vic-20.mdx`), checked on the core: the page's own programs run, and its tables hold.
 */

const doc = (page: string) => fs.readFileSync(path.join(__dirname, "../../docs/content/en", page), "utf8");
const REFERENCE = doc("reference/m6502-assembler/vic-20.mdx");
const GUIDE = doc("guides/machines/vic-20.mdx");
const examples = [...REFERENCE.matchAll(/```text\n([\s\S]*?)```/g)].map((m) => m[1]);

async function assemble(source: string) {
  const output = await new M6502Assembler().compile(source, new M6502AssemblerOptions());
  expect(output.errors.map((e) => `${e.line}: ${e.message}`)).toEqual([]);
  return output.segments.map((s) => ({ startAddress: s.startAddress, emittedCode: s.emittedCode }));
}

describe("the VIC-20's user docs", () => {
  it("the BASIC-line example runs with 8K, and returns to READY", async () => {
    const segments = await assemble(examples[0]);
    const placement = placeVic20Code(segments, undefined, 2);
    expect(placement).toMatchObject({ basicProgram: true });
    const vic = createVic20Session("pal", 2).bootToBasic();
    for (const s of segments) vic.poke(s.startAddress, s.emittedCode);
    vic.typeText("RUN\n").runFrames(30);
    expect(vic.vic(15)).toBe(8);
    expect(vic.screenText().filter((row) => row === "READY.")).toHaveLength(2);
  });

  it.each(Object.keys(VIC20_MODELS) as Vic20Model[])("the cartridge example starts itself and has a screen: %s", async (model) => {
    const segments = await assemble(examples[1]);
    expect(segments).toHaveLength(1);
    const vic = createVic20Session(model, 0);
    vic.insertCartridge({ name: "DOC", chips: [{ address: 0xa000, data: Uint8Array.from(segments[0].emittedCode) }] }).powerOn();
    vic.runFrames(200);
    expect(vic.vic(15)).toBe(8);
    // --- The KERNAL's setup ran: the end of memory, the screen cleared, CHROUT's vector, the jiffy clock's timer
    expect(vic.peekWord(0x0283)).toBe(0x1e00);
    expect(vic.screenText().every((row) => row.trim() === "")).toBe(true);
    expect(vic.peekWord(0x0326)).toBeGreaterThan(0xe000);
  });

  it("the guide's table of RAM expansions is the machine's", () => {
    const rows = [...GUIDE.matchAll(/^\| .*?(None|3K|8K|16K|24K|All) ?.*?\| (\d+) \| \$(\w+) \| \$(\w+) \|$/gm)];
    expect(rows).toHaveLength(VIC20_RAM_PRESETS.length);
    rows.forEach(([, , free, start, screen], i) => {
      const { blocks } = VIC20_RAM_PRESETS[i];
      expect(parseInt(start, 16)).toBe(vic20BasicStart(blocks));
      const vic = createVic20Session("pal", blocks).bootToBasic();
      expect(vic.screenText().join("\n")).toContain(`${free} BYTES FREE`);
      expect(vic.peek(0x0288) << 8).toBe(parseInt(screen, 16));
    });
  });

  it("RUN/STOP with RESTORE ends a wait for a drive that was not ready", () => {
    const vic = createVic20Session("pal", 0).bootToBasic();
    const line = [...'LOAD"$",8\r'].map((c) => c.charCodeAt(0));
    vic.poke(0x0277, line).poke(0xc6, line.length).runFrames(600);
    expect(vic.isWaitingForKey()).toBe(false);
    vic.keyDown(vic.key("STOP")).runFrames(2).setRestore(true).runFrames(2).setRestore(false).keyUp(vic.key("STOP"));
    vic.runUntil(() => vic.isWaitingForKey(), { maxFrames: 300 }, "the warm start");
  });
});
