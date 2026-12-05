import { describe, expect, it } from "vitest";

import type { CodeToInject } from "@abstractions/CodeToInject";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import { DebugStepMode } from "@emu/abstractions/DebugStepMode";
import { MEDIA_DISK_A } from "@common/structs/project-const";
import { placeC64Code, type C64Placement } from "@common/commodore/codePlacement";
import { C64_RUN_FROM_DISK_OPTION, c64PrgImage, c64ProgramDisk } from "@common/commodore/programFiles";
import { M6502Assembler, M6502AssemblerOptions } from "@main/m6502-compiler/m6502-assembler";

import { createC64Session } from "../harness/c64";
import { createC64Machine } from "../harness/c64/machine";

/*
 * The C64's disk workflow on the real core (`dev/plans/commodore/IDE_INTEGRATION.md` step 7l): the disk the `.d64`
 * export and Run from disk write loads through the true 1541 with `LOAD"*",8,1` and starts with `RUN` or `SYS`;
 * Run from disk, played as the controller plays the machine's flow, writes nothing into RAM and lets the drive
 * load the program.
 */

async function build(source: string): Promise<{ code: CodeToInject; placement: C64Placement }> {
  const output = await new M6502Assembler().compile(source, new M6502AssemblerOptions());
  expect(output.errors.map((e) => e.message)).toEqual([]);
  const segments = output.segments.map((s) => ({ startAddress: s.startAddress, bankOffset: 0, emittedCode: s.emittedCode }));
  const placement = placeC64Code(segments, output.entryAddress);
  if ("code" in placement) throw new Error(placement.code);
  return { code: { model: "c64", entryAddress: output.entryAddress, segments, options: {} }, placement };
}

function diskOf(placement: C64Placement, name: string): Uint8Array {
  return c64ProgramDisk(c64PrgImage(placement) as Uint8Array, name);
}

const BASIC_PROGRAM = `
  .org $0801
  .basicstart
  lda #7
  sta $c000
  rts
`;

const MACHINE_CODE = `
  .org $c100
start:
  lda #9
  sta $c000
  rts
  .ent start
`;

describe("C64 program disk", () => {
  it("loads through the true drive with LOAD\"*\",8,1 and starts a BASIC stub with RUN", async () => {
    const { placement } = await build(BASIC_PROGRAM);
    const c64 = createC64Session();
    c64.mountD64(diskOf(placement, "stub")).bootToBasic();
    c64.typeText('LOAD"*",8,1\n');
    c64.runUntil(() => c64.screenText().some((row) => row.startsWith("LOADING")), { maxFrames: 1500 }, "LOADING");
    c64.runUntil(() => c64.isWaitingForKey(), { maxFrames: 1500 }, "READY after the LOAD");
    expect(c64.screenText().join("\n")).toContain("SEARCHING FOR *");
    c64.typeText("RUN\n");
    c64.runUntil(() => c64.peek(0xc000) === 7, { maxFrames: 300 }, "the program's store");
  });

  it("loads machine code at its own address, which SYS starts", async () => {
    const { placement } = await build(MACHINE_CODE);
    const c64 = createC64Session();
    c64.mountD64(diskOf(placement, "code")).bootToBasic();
    c64.typeText('LOAD"*",8,1\n');
    c64.runUntil(() => c64.screenText().some((row) => row.startsWith("LOADING")), { maxFrames: 1500 }, "LOADING");
    c64.runUntil(() => c64.isWaitingForKey(), { maxFrames: 1500 }, "READY after the LOAD");
    expect(c64.peek(0xc100)).toBe(0xa9);
    c64.typeText(`SYS ${0xc100}\n`);
    c64.runUntil(() => c64.peek(0xc000) === 9, { maxFrames: 300 }, "the program's store");
  });
});

describe("C64 Run from disk", () => {
  it("injects nothing, types LOAD\"*\",8,1 and then SYS: the drive brings the code in", async () => {
    const { code, placement } = await build(MACHINE_CODE);
    const m = await createC64Machine();
    m.setMachineProperty(MEDIA_DISK_A, diskOf(placement, "code"));
    const fromDisk: CodeToInject = { ...code, options: { [C64_RUN_FROM_DISK_OPTION]: true } };
    const typed: string[] = [];
    for (const step of await m.getCodeInjectionFlow("c64")) {
      if (step.type === "ReachExecPoint") {
        const ctx = m.executionContext;
        for (let i = 0; ; i++) {
          if (i > 400) throw new Error("READY not reached");
          ctx.frameTerminationMode = FrameTerminationMode.UntilExecutionPoint;
          ctx.debugStepMode = DebugStepMode.NoDebug;
          ctx.terminationPoint = step.execPoint;
          if (m.executeMachineFrame() === FrameTerminationMode.UntilExecutionPoint) break;
        }
      } else if (step.type === "Inject") {
        expect(m.injectCodeToRun(fromDisk)).toBe(0xc100);
      } else if (step.type === "TypeText") {
        const text = typeof step.text === "function" ? step.text(fromDisk) : step.text;
        typed.push(text);
        m.typeText(text);
      }
    }
    expect(typed).toEqual([`LOAD"*",8,1\rSYS ${0xc100}\r`]);
    // --- Nothing was written: the code arrives with the LOAD
    expect(m.doReadMemory(0xc100)).toBe(0);
    const ctx = m.executionContext;
    for (let i = 0; m.doReadMemory(0xc000) !== 9; i++) {
      if (i > 3000) throw new Error("the program did not run");
      ctx.frameTerminationMode = FrameTerminationMode.Normal;
      ctx.debugStepMode = DebugStepMode.NoDebug;
      m.executeMachineFrame();
    }
    expect(m.doReadMemory(0xc100)).toBe(0xa9);
  });
});
