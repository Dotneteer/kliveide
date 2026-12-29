import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import type { CodeToInject } from "@abstractions/CodeToInject";
import type { MachineConfigSet } from "@common/machines/info-types";
import { playInjectionFlow, type FrameMachine } from "@common/headless/frameRunner";
import { CBM_RUN_FROM_DISK_OPTION } from "@common/commodore/programFiles";
import { VIC20_RAM_PRESETS } from "@emu/machines/commodore/vic20/vic20MachineInfo";
import { vic20BasicEnd, vic20BasicStart } from "@common/commodore/vic20CodePlacement";
import { MC_VIC20_RAM, MI_VIC20 } from "@common/machines/constants";
import { MEDIA_DISK_A, MEDIA_VIC20_CARTRIDGE } from "@common/structs/project-const";
import { DebugStepMode } from "@emu/abstractions/DebugStepMode";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import { DebugSupport } from "@emu/machines/DebugSupport";
import { connectConditionSupport } from "@emu/machines/conditionStore";
import { readVic20Cartridge } from "@emu/machines/commodore/vic20/Vic20CartFile";
import type { Vic20WasmV2Machine } from "@emu/machines/commodore/vic20/Vic20WasmV2Machine";
import { M6502Assembler } from "@main/m6502-compiler/m6502-assembler";
import { cbmTargetOfMachine } from "@renderer/appIde/utils/cbm-code";

import { bootMachineToBasic, createVic20Machine, machineScreenText, runMachineFrames } from "../harness/vic20/machine";

/*
 * Run and Debug on the VIC-20 (`dev/plans/commodore/VIC20.md` step 9k) with the real ROMs: the machine's flow, played as the
 * command line plays it, on every RAM expansion; from disk through the drive; as a cartridge.
 */

const target = cbmTargetOfMachine(MI_VIC20)!;

async function assemble(source: string) {
  const output = await new M6502Assembler().compile(source);
  expect(output.errors.map((e) => e.message)).toEqual([]);
  return output;
}

async function build(source: string, options: Record<string, boolean> = {}): Promise<CodeToInject> {
  const output = await assemble(source);
  return {
    model: MI_VIC20,
    entryAddress: output.entryAddress,
    segments: output.segments.map((s) => ({ startAddress: s.startAddress, bankOffset: 0, emittedCode: s.emittedCode })),
    options
  };
}

async function start(code: CodeToInject, config: MachineConfigSet = {}): Promise<Vic20WasmV2Machine> {
  const machine = await createVic20Machine(config);
  playInjectionFlow(machine as unknown as FrameMachine, await machine.getCodeInjectionFlow(MI_VIC20), { code });
  return machine;
}

/** Stops at the first of the breakpoints, as a debug run does */
function runToBreakpoint(machine: Vic20WasmV2Machine, address: number, maxFrames = 200): void {
  const debug = new DebugSupport(undefined, []);
  connectConditionSupport(debug, machine as never);
  debug.addBreakpoint({ address, exec: true });
  const context = machine.executionContext;
  context.debugSupport = debug;
  for (let i = 0; i < maxFrames; i++) {
    context.frameTerminationMode = FrameTerminationMode.DebugEvent;
    context.debugStepMode = DebugStepMode.StopAtBreakpoint;
    if (machine.executeMachineFrame() === FrameTerminationMode.DebugEvent) return;
  }
  throw new Error(`no stop at $${address.toString(16)}: ${machineScreenText(machine)}`);
}

const word = (machine: Vic20WasmV2Machine, address: number) => machine.doReadMemory(address) | (machine.doReadMemory(address + 1) << 8);

/** The New Project template's program, for the start of BASIC on this machine */
const template = readFileSync(join(__dirname, "../../src/public/project-templates/vic20/default/code/code.k6502.asm"), "utf8");
const templateAt = (start: number) => template.replace(".org $1001", `.org $${start.toString(16)}`);

describe("VIC-20 Run and Debug", () => {
  it.each(Array.from({ length: 32 }, (_, blocks) => blocks))("knows BASIC's memory with RAM blocks %i from the KERNAL", async (blocks) => {
    const machine = bootMachineToBasic(await createVic20Machine({ [MC_VIC20_RAM]: blocks }));
    // --- TXTTAB, MEMSIZ
    expect([word(machine, 0x2b), word(machine, 0x37)]).toEqual([vic20BasicStart(blocks), vic20BasicEnd(blocks)]);
  });

  it.each(VIC20_RAM_PRESETS)("runs and debugs a new project's program with RAM expansion $id", async ({ blocks }) => {
    const code = await build(templateAt(vic20BasicStart(blocks)));
    const { startAddress, emittedCode } = code.segments[0];
    const machine = await start(code, { [MC_VIC20_RAM]: blocks });
    // --- The start of variables is after the program, as after a LOAD
    expect(word(machine, 0x2d)).toBe(startAddress + emittedCode.length);
    // --- `10 SYS nnnn` takes 12 bytes
    const entry = startAddress + 12;
    runToBreakpoint(machine, entry);
    expect(machine.pc).toBe(entry);
    runMachineFrames(machine, 30);
    expect(machineScreenText(machine)).toContain("WELCOME TO KLIVE IDE\nON THE VIC-20\n");
    // --- RTS went back to BASIC, whose variables work after the program
    machine.typeText("A=6*7:PRINT A\r");
    runMachineFrames(machine, 40);
    expect(machineScreenText(machine)).toContain("\n 42\n");
  });

  it("starts code without a BASIC stub with SYS at its entry", async () => {
    const machine = await start(await build("  .model VIC20\n  .org $1800\n  .defb 0\nBegin:\n  lda #5\n  sta $033c\n  rts\n  .ent Begin\n"));
    runMachineFrames(machine, 40);
    expect(machine.doReadMemory(0x033c)).toBe(5);
    expect(machineScreenText(machine)).toContain("SYS 6145");
  });

  it("refuses code the machine has no place for before typing anything", async () => {
    const code = await build(templateAt(0x1201));
    await expect(start(code)).rejects.toThrow(/BASIC starts at \$1001/);
    await expect(start(await build("  .org $a000\n  rts\n"))).rejects.toThrow(/All \(35K\)/);
  });

  it("loads the build from drive 8 at its own address", async () => {
    const source = "  .model VIC20\n  .org $1800\n  lda #9\n  sta $033c\n  rts\n";
    const output = await assemble(source);
    const disk = target.exportFile("d64", output, "game");
    if ("error" in disk) throw new Error(disk.error);
    const code = await build(source, { [CBM_RUN_FROM_DISK_OPTION]: true });
    const machine = await createVic20Machine();
    machine.setMachineProperty(MEDIA_DISK_A, disk.data);
    playInjectionFlow(machine as unknown as FrameMachine, await machine.getCodeInjectionFlow(MI_VIC20), { code });
    expect(machine.doReadMemory(0x1800)).not.toBe(0xa9);
    for (let i = 0; machine.doReadMemory(0x033c) !== 9; i += 10) {
      if (i > 2000) throw new Error(`the program did not run: ${machineScreenText(machine)}`);
      runMachineFrames(machine, 10);
    }
    expect(machineScreenText(machine)).toContain('LOAD"*",8,1');
  });

  const CARTRIDGE = `
    .model VIC20
    .org $a000
    .defw Begin, Begin
    .defb $41, $30, $c3, $c2, $cd
Begin:
    lda #$1e
    sta $900f
Loop:
    jmp Loop
  `;

  it("starts a build as a cartridge from its first instruction, and refuses one nothing starts", async () => {
    const file = target.runCartridgeFile((await assemble(CARTRIDGE)).segments, "game");
    if ("error" in file) throw new Error(file.error);
    const machine = await createVic20Machine();
    expect(await machine.getCodeInjectionFlow(MI_VIC20, { cbmCartridge: true })).toEqual([{ type: "KeepPc" }]);
    machine.setMachineProperty(MEDIA_VIC20_CARTRIDGE, readVic20Cartridge(file.data, "game-run.crt"));
    await machine.hardReset();
    runToBreakpoint(machine, 0xa009);
    expect(machine.pc).toBe(0xa009);
    // --- With it in the port, BASIC never comes: a plain Run says so
    await expect(machine.getCodeInjectionFlow(MI_VIC20)).rejects.toThrow(/Remove the cartridge/);

    expect(target.runCartridgeFile((await assemble("  .org $a000\n  rts\n")).segments, "x")).toEqual({
      error: expect.stringContaining("A0CBM")
    });
  });

  it("refuses code for another machine", async () => {
    const machine = await createVic20Machine();
    await expect(machine.getCodeInjectionFlow("c64")).rejects.toThrow(/cannot run/);
  });
});
