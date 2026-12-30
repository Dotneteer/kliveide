import { describe, expect, it } from "vitest";

import { readLz80nDebugFile } from "@main/lz80n-integration/lz80n-debug-adapter";
import { loadProgram, whereIs } from "./debugProgram";

/* The adapter on recorded lz80nc output; what the debugger makes of it is `lz80n-debug.core.test.ts`. */
describe("the LZ80N debug adapter", () => {
  it.each(["hello", "debug", "banked", "optimized"])("reads everything it needs from %s", (name) => {
    const { problems, sourceLevelDebug: info, listFileItems } = loadProgram(name);
    expect(problems).toEqual([]);
    expect(info.statements.length).toBeGreaterThan(3);
    expect(listFileItems.map((i) => i.address)).toEqual(info.statements.map((s) => s.startAddress));
    info.callables.forEach((c) => {
      for (const s of info.statements.slice(c.firstStatementIndex, c.lastStatementIndex + 1)) expect(s.fileIndex).toBeLessThan(info.files.length);
    });
  });

  it("leaves the library out", () => {
    // --- As if the included file were a module of LZ80N's library, which has no path
    const { sourceLevelDebug: info, problems } = loadProgram("debug", (dbg) => (dbg.files[1] = { library: "shapes" }));
    expect(problems).toEqual([]);
    expect(info.files.map((f) => f.filename.split("/").at(-1))).toEqual(["debug.lz80n"]);
    expect(info.callables.some((c) => c.name === "Counter.add")).toBe(false);
    expect(info.statements.every((s) => s.fileIndex === 0)).toBe(true);
  });

  it("knows banked functions by their page, and calls within a page", () => {
    const { sourceLevelDebug: info } = loadProgram("banked");
    const factorial = info.callables.find((c) => c.name === "factorial")!;
    expect(factorial.partition).toBeGreaterThan(0);
    const calls = info.extensions!.callSites!.filter((c) => c.calleeIndex === factorial.index);
    expect(calls.filter((c) => c.callerIndex === factorial.index).map((c) => c.returnSlotOffset)).toEqual([0]);
    expect(calls.filter((c) => c.callerIndex !== factorial.index).every((c) => c.returnSlotOffset === undefined)).toBe(true);
    expect(info.extensions!.stackedBankCall).toBeDefined();
  });

  it("makes a moved part of the main program and its call one statement", () => {
    const { sourceLevelDebug: info } = loadProgram("banked");
    const perPosition = new Map<string, number>();
    const parts = info.callables.filter((c) => info.extensions!.frames![c.index].partOf === 0);
    expect(parts.length).toBe(2);
    expect(parts.every((c) => c.name === "main program")).toBe(true);
    for (const p of parts) {
      const first = info.statements[p.firstStatementIndex];
      const key = whereIs(info, first.index);
      const same = info.statements.filter((s) => s.startLine === first.startLine && s.startColumn === first.startColumn && s.partition === undefined);
      perPosition.set(key, same.length);
    }
    expect([...perPosition.values()]).toEqual([0, 0]);
  });

  it("says what is missing when the program's code is not what it knows", () => {
    // --- A handler the interrupt routine does not call
    const { problems } = loadProgram("debug", (dbg) => (dbg.functions.find((f) => f.interrupt)!.address -= 1));
    expect(problems.join()).toMatch(/interrupt routine/);
  });

  it("refuses files it cannot trust", () => {
    const { nex, text } = loadProgram("debug");
    expect(readLz80nDebugFile("[]", nex)).toMatch(/not an LZ80N debug file/);
    expect(readLz80nDebugFile(text.replace('"calls"', '"callz"'), nex)).toMatch(/no "calls" list/);
    expect(readLz80nDebugFile(text, nex.slice(1))).toMatch(/another build/);
  });
});
