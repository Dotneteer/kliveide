import { join } from "node:path";
import { describe, expect, it } from "vitest";

import type { CodeToInject } from "@common/abstractions/CodeToInject";
import { MachineControllerState } from "@abstractions/MachineControllerState";
import { MC_RC2014_ROM, MI_RC2014 } from "@common/machines/constants";
import { playInjectionFlow, type FrameMachine } from "@common/headless/frameRunner";
import createAppStore from "@common/state/store";
import { MachineController } from "@emu/machines/MachineController";
import { AssemblerOptions } from "@main/compiler-common/assembler-in-out";
import { SpectrumModelType } from "@main/z80-compiler/SpectrumModelTypes";
import { Z80Assembler } from "@main/z80-compiler/z80-assembler";
import { rc2014ExportFile } from "@renderer/appIde/utils/rc2014-code";
import { createRc2014Session, REPO_ROOT, type Rc2014SessionOptions, type Rc2014TestSession } from "../harness/rc2014";

/**
 * Run, Debug and Inject on the RC2014 (`dev/plans/RC2014_PLAN.md` §3.7), the exports a real board takes, and the project
 * templates.
 */

const TEMPLATES = join(REPO_ROOT, "src/public/project-templates/rc2014");

async function build(source: string): Promise<CodeToInject> {
  const out = source.includes("\n")
    ? await new Z80Assembler().compile(source, new AssemblerOptions())
    : await new Z80Assembler().compileFile(source);
  const errors = out.errors.filter((e) => !e.isWarning);
  if (errors.length) throw new Error(errors.map((e) => e.message).join("\n"));
  return {
    model: MI_RC2014,
    entryAddress: out.entryAddress,
    segments: out.segments.map((s) => ({ startAddress: s.startAddress, bankOffset: 0, emittedCode: s.emittedCode })),
    options: out.injectOptions
  };
}

/** Plays Run as the headless runner does; the machine then stands at the program's first instruction */
async function runOn(s: Rc2014TestSession, code: CodeToInject): Promise<Rc2014TestSession> {
  const flow = await s.machine.getCodeInjectionFlow(MI_RC2014, undefined, code);
  playInjectionFlow(s.machine as unknown as FrameMachine, flow, { code });
  return s;
}
const run = async (code: CodeToInject, options: Rc2014SessionOptions = { rom: "scm" }) =>
  runOn(await createRc2014Session(options), code);

const MARK = (org: number) => ` .model RC2014\n .org ${org}\nStart:\n ld a,42h\n ld (9000h),a\n jr $\n`;

describe("RC2014 Run through the monitor", () => {
  it.each([0x8000, 0xf000])("starts a program at %i, standing at its first instruction", async (org) => {
    const s = await run(await build(MARK(org)));
    expect([s.machine.pc, s.peek(0x9000)]).toEqual([org, 0]);
    s.runFrames(1);
    expect([s.peek(0x9000), s.machine.romName]).toEqual([0x42, { key: "emu.rc2014.bank.monitor" }]);
  });

  it.each(["mini2", "pro"])("runs on the %s, in the RAM and as the ROM", async (model) => {
    const s = await run(await build(MARK(0x8000)), { model, rom: "scm" });
    expect([s.machine.pc, s.runFrames(1).peek(0x9000)]).toEqual([0x8000, 0x42]);
    // --- A ROM of 16K, which the Classic II has no window for
    const rom = await build(" .model RC2014\n .org 0\n ld a,42h\n jp 3000h\n .org 3000h\n ld (9001h),a\n jr $\n");
    await runOn(s, rom);
    s.runFrames(1);
    expect([s.peek(0x9001), s.machine.memoryView.romPages]).toEqual([0x42, 2]);
    // --- The monitor comes back with its own window
    await runOn(s, await build(MARK(0x8000)));
    expect([s.machine.pc, s.machine.memoryView.romPages]).toEqual([0x8000, 1]);
    await expect(run(rom)).rejects.toThrow("8K, up to $1FFF");
  });

  it("gives a RET back to the monitor", async () => {
    const s = await run(await build(" .model RC2014\n .org 8000h\n ret\n"));
    s.runFrames(2).waitForPrompt();
    expect(s.screenText().join("\n")).toContain("*G 8000");
  });

  it("assembles to 8000h without an .org, and refuses another machine's code", async () => {
    const out = await new Z80Assembler().compile(" .model RC2014\n nop\n");
    expect([out.errors, out.modelType, out.segments[0].startAddress]).toEqual([[], SpectrumModelType.RC2014, 0x8000]);
    const s = await createRc2014Session({ rom: "scm" });
    await expect(s.machine.getCodeInjectionFlow("sp48")).rejects.toThrow(/sp48/);
  });

  it("says it needs the monitor when another ROM is in the machine", async () => {
    const s = await createRc2014Session({ config: { [MC_RC2014_ROM]: "file" } });
    await expect(runOn(s, await build(MARK(0x8000)))).rejects.toThrow("Small Computer Monitor");
  });

  it("does not type into anything but the prompt", async () => {
    const s = await createRc2014Session({ rom: "scm" });
    s.bootRom([0x18, 0xfe]);
    const flow = await s.machine.getCodeInjectionFlow(MI_RC2014);
    expect(() => playInjectionFlow(s.machine as unknown as FrameMachine, flow, {})).toThrow("did not show its prompt");
  });

  it("refuses code in the monitor's memory", async () => {
    await expect(run(await build(MARK(0xfc00)))).rejects.toThrow("$FC00");
  });
});

describe("RC2014 Run as the ROM", () => {
  it("puts a program for 0000h into the socket, whatever ROM is there", async () => {
    const s = await run(await build(MARK(0)), { config: { [MC_RC2014_ROM]: "file" } });
    expect([s.machine.pc, s.peek(0), s.peek(1), s.peek(0x1fff)]).toEqual([0, 0x3e, 0x42, 0xff]);
    expect(s.machine.romName).toEqual({ key: "emu.rc2014.bank.program" });
    s.runFrames(1);
    expect(s.peek(0x9000)).toBe(0x42);
    // --- It is the ROM: RESET starts it again
    s.poke(0x9000, 0).pressReset().runFrames(1);
    expect(s.peek(0x9000)).toBe(0x42);
  });

  it("comes out at the next Run through the monitor", async () => {
    const s = await run(await build(MARK(0)));
    await runOn(s, await build(MARK(0x8000)));
    expect([s.machine.pc, s.machine.romName]).toEqual([0x8000, { key: "emu.rc2014.bank.monitor" }]);
  });

  it("refuses code in both kinds of memory", async () => {
    await expect(run(await build(" .org 0\n nop\n .org 8000h\n nop\n"))).rejects.toThrow("$8000");
  });
});

describe("RC2014 Inject", () => {
  it("writes into the RAM and restarts nothing", async () => {
    const s = (await createRc2014Session({ rom: "scm" })).waitForPrompt();
    const frames = s.rc2014.GetFrames();
    s.machine.injectCode(await build(MARK(0x8000)));
    expect([s.peek(0x8000), s.rc2014.GetFrames()]).toEqual([0x3e, frames]);
    s.type("G 8000\n").runFrames(5);
    expect(s.peek(0x9000)).toBe(0x42);
  });

  it("refuses a ROM program", async () => {
    const s = await createRc2014Session({ rom: "scm" });
    const code = await build(MARK(0));
    expect(() => s.machine.injectCode(code)).toThrow("ROM");
  });
});

describe("RC2014 Debug", () => {
  it.each([0x8000, 0x0000])("stops at a breakpoint on the first instruction of a program at %i", async (org) => {
    const s = await createRc2014Session({ rom: "scm" });
    const messenger = {
      sendMessage: async () => ({ type: "ApiMethodResponse", result: undefined as unknown }),
      postMessage: () => {}
    };
    const controller = new MachineController(createAppStore("emu", (async () => {}) as any), messenger as any, s.machine as any);
    controller.debugSupport = s.attachDebugSupport();
    controller.debugSupport.addBreakpoint({ address: org, exec: true });
    await controller.runCode(await build(MARK(org)), undefined, true, false);
    for (let i = 0; i < 400 && controller.state !== MachineControllerState.Paused; i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
    expect([controller.state, s.machine.pc, s.peek(0x9000)]).toEqual([MachineControllerState.Paused, org, 0]);
    await controller.stop();
  });
});

describe("RC2014 exports", () => {
  it("a HEX file is loaded back by the monitor and started with G", async () => {
    const file = rc2014ExportFile("hex", await build(MARK(0x8000)));
    if (!("text" in file)) throw new Error(JSON.stringify(file));
    const s = (await createRc2014Session({ rom: "scm" })).waitForPrompt();
    s.clearText().send(file.text).waitForText("Ready").waitForPrompt().type("G 8000\n").runFrames(5);
    expect(s.peek(0x9000)).toBe(0x42);
  });

  it("a ROM image is a 64K chip that starts in the bank the jumpers choose", async () => {
    const file = rc2014ExportFile("bin", await build(MARK(0)), { bank: 5 });
    if (!("data" in file)) throw new Error(JSON.stringify(file));
    expect([file.data.length, file.data[0], file.data[5 * 0x2000]]).toEqual([0x10000, 0xff, 0x3e]);
    const s = (await createRc2014Session({ rom: file.data, bank: 5 })).runFrames(1);
    expect(s.peek(0x9000)).toBe(0x42);
  });
});

describe("RC2014 project templates", () => {
  it("default: greets and echoes through the monitor, and goes back to it", async () => {
    const s = await run(await build(join(TEMPLATES, "default/code/code.kz80.asm")));
    s.clearText().waitForText("Hello from the RC2014!").clearText().type("abc").waitForText("abc");
    s.type("\n").runFrames(5).waitForPrompt();
  });

  it("rom: greets, and echoes from the receive interrupt with the character on the LEDs", async () => {
    const s = await run(await build(join(TEMPLATES, "rom/code/code.kz80.asm")), {});
    s.waitForText("Hello from your own ROM! Type something.\r\n").runFrames(2).clearText().type("Hi").waitForText("Hi");
    expect(s.leds).toBe("i".charCodeAt(0));
  });

  it.each(["pro", "zedpro"])("rom-sio: the same on the %s", async (model) => {
    const s = await run(await build(join(TEMPLATES, "rom-sio/code/code.kz80.asm")), { model });
    s.waitForText("Hello from your own ROM! Type something.\r\n").runFrames(2).clearText().type("Hello").waitForText("Hello");
    expect(s.leds).toBe("o".charCodeAt(0));
  });

  it("the Zed Pro takes no program for the RAM", async () => {
    const code = await build(join(TEMPLATES, "default/code/code.kz80.asm"));
    await expect(run(code, { model: "zedpro" })).rejects.toThrow(/has no RAM until/);
  });
});
