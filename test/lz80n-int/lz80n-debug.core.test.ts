import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { FIXTURES } from "./lz80ncReplay";
import { startDebugging, whereIs } from "./debugProgram";

/*
 * The source-level debugger on real LZ80N programs (`fixtures/debug.lz80n`) and the Next core: the build Klive
 * makes for debugging (-O0), one with every function in a page of its own, and an optimized one. All three must
 * look the same to the user.
 */
let temp: string;
beforeAll(() => (temp = fs.mkdtempSync(path.join(os.tmpdir(), "klive-lz80n-debug-"))));
afterAll(() => fs.rmSync(temp, { recursive: true, force: true }));

const lines = fs.readFileSync(path.join(FIXTURES, "debug.lz80n"), "utf8").split("\n");
/** The number of the line that starts with `text`, so the tests do not name line numbers. */
const line = (text: string) => {
  const found = lines.findIndex((l) => l.trim().startsWith(text)) + 1;
  if (!found) throw new Error(`no line '${text}'`);
  return found;
};
const at = (text: string) => `debug:${line(text)}`;

describe.each(["debug", "banked", "optimized"])("source-level debugging of LZ80N (%s)", (build) => {
  it("steps through the main program, into, over and out of functions", async () => {
    const p = await startDebugging(build, temp);
    expect(p.problems).toEqual([]);
    expect(p.runTo(line("word ticks"))).toBe(at("word ticks"));
    expect(p.callStack()).toEqual([`main program ${line("word ticks")}`]);
    expect(p.runTo(line("word r"))).toBe(at("word r"));
    expect(p.step("into")).toBe(at("for i = 0, 3"));
    expect(p.callStack()).toEqual([`touch ${line("for i = 0, 3")}`, `main program ${line("word r")}`]);
    expect(p.step("over")).toBe(at("if n == i"));
    expect(p.step("over")).toBe(at("elseif n == 9"));
    expect(p.step("out")).toBe(`back in ${at("word r")}`);
    expect(p.returned()).toEqual({ "touch()": "7" });
    expect(p.step("over")).toBe(at("r = factorial(4)"));
    // --- Over a recursive call: every activation of it
    expect(p.step("over")).toBe(at("r = twice(3)"));
    expect(p.watch("r")).toBe("24");
    expect(p.step("overLine")).toBe(at("r = counter.add"));
    expect(p.watch("r")).toBe("8");
    // --- A method in an included file
    expect(p.step("into")).toMatch(/^shapes:/);
    expect(p.watch("self.total")).toBe("5");
    expect(p.step("out")).toBe(`back in ${at("r = counter.add")}`);
    p.runTo(line("raw()"));
    expect(p.step("into")).toBe(at("ld a,2"));
    expect(p.step("over")).toBe(at("nop"));
  });

  it("shows every activation of a recursive function with its own variables", async () => {
    const p = await startDebugging(build, temp);
    p.runTo(line("r = twice(3)"));
    // --- LZ80N computes the right operand, factorial(2), first
    p.runTo(line("return 1"));
    expect(p.callStack()).toHaveLength(4);
    expect(p.runTo(line("return 1"))).toBe(at("return 1"));
    const recursion = line("return n * factorial");
    expect(p.callStack()).toEqual([
      `factorial ${line("return 1")}`,
      `factorial ${recursion}`,
      `factorial ${recursion}`,
      `twice ${line("return factorial(v)")}`,
      `main program ${line("r = twice(3)")}`
    ]);
    expect([0, 1, 2].map((f) => p.locals(f))).toEqual([
      { n: "1", before: "2" },
      { n: "2", before: "4" },
      { n: "3", before: "6" }
    ]);
    expect(p.locals(3)).toEqual({ v: "3" });
    expect(p.watch("before + 1", 2)).toBe("7");
    // --- Just returned to: its variables are still on the stack, and its own again
    expect(p.step("out")).toBe(`back in ${at("return n * factorial")}`);
    expect(p.returned()).toEqual({ "factorial()": "1" });
    expect([0, 1].map((f) => p.locals(f))).toEqual([{ n: "2", before: "4" }, { n: "3", before: "6" }]);
    expect(p.watch("n")).toBe("2");
    expect(p.step("runToFrame", { targetFrame: 2 })).toBe(`back in ${at("return factorial(v)")}`);
    expect(p.callStack()).toHaveLength(2);

    // --- A string of 65 bytes on the stack puts what is above it at odd addresses
    p.runTo(line("return len(mine)"));
    expect(p.callStack()).toHaveLength(4);
    expect([0, 1, 2].map((f) => [p.locals(f).depth, p.locals(f).mine])).toEqual([
      ["0", '"a210"'],
      ["1", '"a21"'],
      ["2", '"a2"']
    ]);
  });

  it("shows globals, records, arrays and data outside the 64K", async () => {
    const p = await startDebugging(build, temp);
    p.runTo(line("word r"));
    expect(p.globals()).toMatchObject({
      ready: "true",
      name: '"Klive"',
      speed: "-1.5",
      ratio: "2.25",
      big: "-100000",
      low: "-5",
      LIMIT: "3",
      TITLE: '"debug"'
    });
    const globals = p.sections().globals;
    const things = globals.find((n) => n.name === "things")!;
    expect(things.type).toBe("Thing[4]");
    const fields = things.expand!()[2].expand!();
    expect(fields.map((f) => [f.name, f.type])).toEqual([["id", "byte"], ["pos", "Point"], ["tags", "byte[3]"]]);
    expect(fields[1].expand!().map((f) => [f.name, f.value])).toEqual([["x", "0"], ["dy", "0.5"]]);
    // --- The far array is not in the CPU's 64K: no address to show, and nothing to write or watch by address
    expect(globals.find((n) => n.name === "cave")!.address).toBeUndefined();
    const values = (texts: string[]) => texts.map((text) => p.watch(text));
    expect(values(["cave[2][4999]", "things[2].pos.dy * 4", "grid[1][2]", 'name .. "!"', "speed", "not ready and true"])).toEqual([
      "1234",
      "2",
      "12",
      '"Klive!"',
      "-1.5",
      "false"
    ]);
    expect(p.watch("things[9].id")).toMatch(/^error/);
    p.step("into");
    expect(p.watch("t.pos.dy")).toBe("0.5");
    expect(p.locals()).toMatchObject({ label: '"Klive"', n: "1" });
  });

  it("keeps the two loop variables of one name apart", async () => {
    const p = await startDebugging(build, temp);
    p.runTo(line("grid[1][i]"));
    expect(p.locals()).toEqual({ i: "0" });
    p.runTo(line("r += i"));
    expect(p.locals()).toEqual({ i: "5" });
    expect(p.callStack()).toEqual([`main program ${line("r += i")}`]);
  });

  it("steps through a loop whose parts may have been moved into pages", async () => {
    const p = await startDebugging(build, temp);
    p.runTo(line("for i = 5, 6"));
    // --- `byte(twice(2))` calls down two levels from inside the loop
    const loop = ["r += i", "if r > 100", "elseif r > 50", "grid[0][i - 5]", "name = name"].map(at);
    expect(loop.map(() => p.step("over"))).toEqual(loop);
    expect(p.step("over")).toBe(at("for i = 5, 6"));
    expect(p.step("over")).toBe(loop[0]);
    // --- r is 14 + 5 now; make the branch with the calls run
    const r = p.info.extensions!.variables.find((v) => v.name === "r")!.location as { address: number };
    p.session.poke(r.address, 200);
    p.step("over");
    expect(p.watch("i")).toBe("6");
    expect(p.watch("name")).toBe('"Klive5"');
    expect([p.step("over"), p.step("over"), p.step("over")]).toEqual(["things[1].pos.x", "things[1].id", "things[1].tags[0]"].map(at));
    expect(p.watch("things[1].id")).toBe("4");
    expect(p.watch("r")).toBe("206");
    expect(p.callStack()).toEqual([`main program ${line("things[1].tags[0]")}`]);
  });

  it("stops in an interrupt handler and shows what it interrupted", async () => {
    const p = await startDebugging(build, temp);
    p.runTo(line("vsync()"));
    p.runTo(line("ticks += 1"));
    expect(p.callStack()).toEqual([`interrupt frame ${line("ticks += 1")}`, `main program ${line("vsync()")}`]);
    // --- A step in the main program does not stop in the handler
    p.runTo(line("vsync()"));
    expect(p.step("over")).toBe(at("while true"));
    expect(p.step("over")).toBe(at("vsync()"));
  });

  it("has the stack each activation needs at every statement of the program", async () => {
    const p = await startDebugging(build, temp);
    p.runTo(line("word ticks"));
    const seen = new Set<string>();
    let deepest = 0;
    for (let i = 0; i < 400; i++) {
      const where = p.step("into");
      if (where === at("vsync()")) break;
      const chain = p.chain();
      deepest = Math.max(deepest, chain.length);
      if (!where.startsWith("back")) {
        seen.add(where);
        // --- A moved part of the main program runs below its calls; stepping treats it as the main program itself
        const pc = p.session.machine.pc;
        const here = p.info.statements[p.index.statementAt(pc, p.index.partitionNow(p.session.machineView(), pc))].callableIndex;
        if (p.info.extensions!.frames[here].partOf === undefined) expect([where, p.session.machine.sp]).toEqual([where, chain[0].baseline]);
      }
    }
    expect(p.step("over")).toBe(at("while true"));
    expect(deepest).toBe(5);
    expect(seen.size).toBeGreaterThan(35);
  });

  it("knows the calling statement wherever the program is paused", async () => {
    const p = await startDebugging(build, temp);
    p.runTo(line("byte e"));
    let inRuntime = 0;
    for (let i = 0; i < 400; i++) {
      p.session.step(23);
      const stack = p.callStack();
      expect(stack.at(-1), `PC ${p.session.machine.pc.toString(16)}, ${stack.join(" < ")}`).toMatch(/^main program \d+$/);
      if (stack[0] === "runtime") inRuntime++;
      expect(stack.join()).not.toContain("?");
    }
    expect(inRuntime).toBeGreaterThan(50);
  });
});

describe("the source position of a pause", () => {
  it("is a statement of the program", async () => {
    const p = await startDebugging("debug", temp);
    p.runTo(line("r = factorial(4)"));
    expect(whereIs(p.info, p.debug.statementTracker!.current)).toBe(at("r = factorial(4)"));
  });
});
