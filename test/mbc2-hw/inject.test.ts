import { join } from "node:path";
import { describe, expect, it } from "vitest";

import type { CodeToInject } from "@common/abstractions/CodeToInject";
import { MachineControllerState } from "@abstractions/MachineControllerState";
import { MC_MBC2_BOOT, MC_MBC2_RTC, MI_MBC2 } from "@common/machines/constants";
import { playInjectionFlow, type FrameMachine } from "@common/headless/frameRunner";
import { machineRegistry } from "@common/machines/machine-registry";
import createAppStore from "@common/state/store";
import { MachineController } from "@emu/machines/MachineController";
import { AssemblerOptions } from "@main/compiler-common/assembler-in-out";
import { Z80Assembler } from "@main/z80-compiler/z80-assembler";
import { SpectrumModelType } from "@main/z80-compiler/SpectrumModelTypes";
import { mbc2ExportFile } from "@renderer/appIde/utils/mbc2-code";
import { createMbc2Session, REPO_ROOT, type Mbc2SessionOptions, type Mbc2TestSession } from "../harness/mbc2";

/**
 * Run, Debug and Inject on the Z80-MBC2 (`dev/plans/Z80_MBC2_PLAN.md` §3.6), the exports a real board takes, and the
 * project templates.
 */

const TEMPLATES = join(REPO_ROOT, "src/public/project-templates/mbc2");

async function build(source: string): Promise<CodeToInject> {
  const out = source.includes("\n")
    ? await new Z80Assembler().compile(source, new AssemblerOptions())
    : await new Z80Assembler().compileFile(source);
  const errors = out.errors.filter((e) => !e.isWarning);
  if (errors.length) throw new Error(errors.map((e) => e.message).join("\n"));
  return {
    model: "mbc2",
    entryAddress: out.entryAddress,
    segments: out.segments.map((s) => ({ startAddress: s.startAddress, bankOffset: 0, emittedCode: s.emittedCode })),
    options: out.injectOptions
  };
}

/** Plays Run as the headless runner does; the machine then stands at the program's first instruction */
async function run(code: CodeToInject, options: Mbc2SessionOptions = {}): Promise<Mbc2TestSession> {
  const s = await createMbc2Session(options);
  playInjectionFlow(s.machine as unknown as FrameMachine, await s.machine.getCodeInjectionFlow("mbc2"), { code });
  return s;
}

const MARK = (org: number) => ` .model Z80MBC2\n .org ${org}\nStart:\n ld a,42h\n ld (9000h),a\n jr $\n`;

describe("Z80-MBC2 Run", () => {
  it.each([0x0000, 0x0100, 0x8000])("starts a program at %i, standing at its first instruction", async (org) => {
    const s = await run(await build(MARK(org)));
    expect([s.machine.pc, s.held, s.peek(0x9000)]).toEqual([org, false, 0]);
    s.runFrames(1);
    expect(s.peek(0x9000)).toBe(0x42);
  });

  it("starts a program whatever boot mode is kept, and keeps the mode", async () => {
    const s = await run(await build(MARK(0)), { bootMode: "basic" });
    s.runFrames(1);
    expect(s.peek(0x9000)).toBe(0x42);
    expect(s.machine.takeConfigChanges()).toBeUndefined();
  });

  it("assembles to 0000h without an .org, and refuses another machine's code", async () => {
    const out = await new Z80Assembler().compile(" .model Z80MBC2\n nop\n");
    expect(out.errors).toEqual([]);
    expect([out.modelType, out.segments[0].startAddress]).toEqual([SpectrumModelType.Z80MBC2, 0]);
    const s = await createMbc2Session();
    await expect(s.machine.getCodeInjectionFlow("sp48")).rejects.toThrow(/sp48/);
  });

  it("refuses code where the jump to the entry goes", async () => {
    const s = await createMbc2Session();
    const code = await build(" .org 0\n .defb 1,2,3\n .org 8000h\n .ent $\n nop\n");
    expect(() => s.machine.injectCodeToRun(code)).toThrow(/needs \$0000-\$0002/);
  });

  it("Inject writes into the memory the Z80 sees, and restarts nothing", async () => {
    const s = (await createMbc2Session()).boot([0x18, 0xfe]).runFrames(3);
    s.machine.injectCode(await build(" .org 4000h\n .defb 1,2,3\n"));
    expect([s.peek(0x4000), s.peek(0x4002), s.machine.pc, s.mbc2.GetFrames()]).toEqual([1, 3, 0, 3]);
    s.pressReset().step().runFrames(1);
    expect([s.held, s.machine.pc]).toEqual([false, 0]);
  });
});

describe("Z80-MBC2 breakpoints and the boot", () => {
  it("a breakpoint at 0000h does not stop while IOS holds the Z80, then stops once before the first instruction", async () => {
    const s = await createMbc2Session();
    s.breakpoint(0);
    expect(() => s.debug("continue", { maxFrames: 20 })).toThrow(/Timed out/);
    s.machine.setBootProgram([{ startAddress: 0, emittedCode: [0x3c, 0x3c, 0x18, 0xfd] }], 0);
    s.pressReset();
    expect(s.debug("continue")).toBe(0);
    expect(s.held).toBe(false);
    // --- The loop goes back to 0001h: 0000h is not met again
    expect(() => s.debug("continue", { maxFrames: 5 })).toThrow(/Timed out/);
  });
});

describe("Z80-MBC2 exports", () => {
  /** Exports the code as Intel HEX and sends it to a board that waits in iLoad */
  async function loaded(code: CodeToInject): Promise<Mbc2TestSession> {
    const file = mbc2ExportFile("hex", code);
    if (!("text" in file)) throw new Error(JSON.stringify(file));
    const s = await createMbc2Session({ bootMode: "iload" });
    return s.waitForText("file:\r\n").send(file.text).waitForText("starting\r\n").runFrames(5);
  }

  it("a HEX file of a program at 0000h is loaded and started by iLoad", async () => {
    expect((await loaded(await build(MARK(0)))).peek(0x9000)).toBe(0x42);
  });

  it("a HEX file starts at the entry, whatever stands below it", async () => {
    const source = " .org 3f00h\n .defb 1\n .org 4000h\n .defb 77h\nMain:\n .ent Main\n ld a,42h\n ld (9000h),a\n jr $\n";
    const s = await loaded(await build(source));
    expect([s.peek(0x9000), s.peek(0x4000), s.peek(0x3f00)]).toEqual([0x42, 0x77, 1]);
  });

  it("AUTOBOOT.BIN starts at 0000h, with a jump for another entry", async () => {
    const at0 = mbc2ExportFile("bin", await build(MARK(0)));
    if (!("data" in at0)) throw new Error(JSON.stringify(at0));
    expect(Array.from(at0.data.slice(0, 2))).toEqual([0x3e, 0x42]);

    const high = mbc2ExportFile("bin", await build(MARK(0x100)));
    if (!("data" in high)) throw new Error(JSON.stringify(high));
    expect([Array.from(high.data.slice(0, 4)), high.data.length]).toEqual([[0xc3, 0x00, 0x01, 0x00], 0x107]);
    // --- IOS loads the file at 0000h and starts it there
    const s = (await createMbc2Session()).boot(high.data).runFrames(1);
    expect(s.peek(0x9000)).toBe(0x42);
  });
});

describe("Z80-MBC2 project templates", () => {
  it("default: greets, blinks the USER light and echoes", async () => {
    const s = await run(await build(join(TEMPLATES, "default/code/code.kz80.asm")));
    s.waitForText("Hello from the Z80-MBC2!\r\n").clearText().send("abc").waitForText("abc");
    const changes = countLedChanges(s, 200); // 4 s
    expect(changes).toBeGreaterThan(3);
    expect(changes).toBeLessThan(40);
  });

  it("systick: counts seconds and blinks ten times a second", async () => {
    const s = await run(await build(join(TEMPLATES, "systick/code/code.kz80.asm")));
    s.waitForText("\r01").clearText();
    const changes = countLedChanges(s, 510); // 10.2 s
    expect(changes).toBeGreaterThanOrEqual(99);
    expect(changes).toBeLessThanOrEqual(102);
    expect(s.text()).toBe("\r02\r03\r04\r05\r06\r07\r08\r09\r10\r11");
  });

  function countLedChanges(s: Mbc2TestSession, frames: number): number {
    let changes = 0;
    let last = s.mbc2.GetUserLed();
    for (let i = 0; i < frames; i++) {
      const now = s.runFrames(1).mbc2.GetUserLed();
      if (now !== last) changes++;
      last = now;
    }
    return changes;
  }
});

describe("Z80-MBC2 in the IDE's machine controller", () => {
  /** A controller on a real board, with the messages it sends to the main process */
  async function controlled(options: Mbc2SessionOptions = {}) {
    const s = await createMbc2Session(options);
    const store = createAppStore("emu", (_) => {});
    const sent: string[] = [];
    const messenger = {
      sendMessage: async (message: { method?: string }) => {
        sent.push(message.method ?? "");
        return { type: "ApiMethodResponse", result: undefined };
      },
      postMessage: () => {}
    };
    const info = machineRegistry.find((m) => m.machineId === MI_MBC2)!;
    const controller = new MachineController(store, messenger as any, s.machine as any, info);
    controller.debugSupport = s.attachDebugSupport();
    return { s, store, sent, controller };
  }
  const until = async (condition: () => boolean) => {
    for (let i = 0; i < 400 && !condition(); i++) await new Promise((r) => setTimeout(r, 10));
    expect(condition()).toBe(true);
  };

  it("Debug stops at a breakpoint on the first instruction of a program at 0000h, once", async () => {
    const { s, controller } = await controlled();
    controller.debugSupport!.addBreakpoint({ address: 0, exec: true });
    await controller.runCode(await build(MARK(0)), undefined, true, false);
    await until(() => controller.state === MachineControllerState.Paused);
    expect([s.machine.pc, s.peek(0x9000)]).toEqual([0, 0]);
    await controller.start();
    await until(() => s.peek(0x9000) === 0x42);
    await controller.stop();
  });

  it("a mode picked on the terminal goes into the configuration and the project (G5)", async () => {
    const { s, store, sent, controller } = await controlled();
    await controller.start();
    s.machine.typeKey({ key: "5" });
    await until(() => store.getState().emulatorState?.config?.[MC_MBC2_BOOT] === "iload");
    await until(() => sent.includes("saveProject"));
    await controller.stop();
    // --- The other settings are kept
    expect(store.getState().emulatorState?.config).toEqual({ [MC_MBC2_RTC]: false, [MC_MBC2_BOOT]: "iload" });
    expect(sent.filter((m) => m === "saveProject")).toHaveLength(1);
  });
});
