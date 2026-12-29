import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { M6502Assembler } from "@main/m6502-compiler/m6502-assembler";
import { MC_VIC20_RAM } from "@common/machines/constants";
import { DebugStepMode } from "@emu/abstractions/DebugStepMode";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import { VIC20_PARTITION_BASIC, VIC20_PARTITION_COLOR, VIC20_PARTITION_KERNAL } from "@common/commodore/vic20Partitions";
import { VIC20_RAM_PRESETS, VIC20_TIMINGS } from "@emu/machines/commodore/vic20/vic20MachineInfo";
import { vic20Palette } from "@emu/machines/commodore/vic20/vic20Palette";
import { VIC20_PROFILES } from "@emu/machines/commodore/vic20/vic20Profiles";
import type { Vic20WasmV2Machine } from "@emu/machines/commodore/vic20/Vic20WasmV2Machine";

import { bootMachineToBasic, createVic20Machine, machineScreenText, runMachineFrames } from "../harness/vic20/machine";
import { keysForChar } from "../harness/vic20";

/*
 * The VIC-20's IDE host (`dev/plans/commodore/VIC20.md`, step 9d): the models and the RAM expansion boot to READY, BASIC
 * is typed through the host's key codes, and the TV window shows the text centred in its border.
 */

/** Types through `setKeyStatus`, as the emulator's keyboard does */
function type(machine: Vic20WasmV2Machine, text: string): void {
  for (const char of text) {
    const codes = keysForChar(char).map((key) => key.pb * 8 + key.pa);
    codes.forEach((code) => machine.setKeyStatus(code, true));
    runMachineFrames(machine, 3);
    codes.forEach((code) => machine.setKeyStatus(code, false));
    runMachineFrames(machine, 3);
  }
}

describe("The VIC-20's IDE host", () => {
  it.each([
    ["vic20-pal", 0, "3583"],
    ["vic20-ntsc", 0, "3583"],
    ["vic1001", 0, "3583"],
    ["vic20-pal", 2, "11775"],
    ["vic20-ntsc", 2, "11775"]
  ])("%s with RAM blocks %d boots and runs typed BASIC", async (modelId, blocks, free) => {
    const machine = bootMachineToBasic(await createVic20Machine({ [MC_VIC20_RAM]: blocks }, modelId));
    expect(machineScreenText(machine)).toContain(`${free} BYTES FREE`);
    type(machine, "10 PRINT 6*7\nRUN\n");
    runMachineFrames(machine, 20);
    expect(machineScreenText(machine)).toMatch(/RUN\n 42\n\nREADY\./);
  });

  it("fits every preset of the menu", async () => {
    for (const { blocks } of VIC20_RAM_PRESETS) {
      const machine = await createVic20Machine({ [MC_VIC20_RAM]: blocks });
      expect(machine.runtime!.exports.vic20GetRamBlocks()).toBe(blocks);
    }
  });

  it("keeps the RAM expansion and restarts the machine on a hard reset", async () => {
    const machine = bootMachineToBasic(await createVic20Machine({ [MC_VIC20_RAM]: 2 }));
    machine.hardReset();
    expect(machine.runtime!.exports.vic20GetRamBlocks()).toBe(2);
    expect(machineScreenText(bootMachineToBasic(machine))).toContain("11775 BYTES FREE");
  });

  it.each(VIC20_PROFILES.map((p) => [p.modelId, p] as const))("%s: the window has the text centred in the border", async (modelId, profile) => {
    const machine = bootMachineToBasic(await createVic20Machine({}, modelId));
    const { width, height, clockHz, cyclesPerLine, lines } = VIC20_TIMINGS[profile.timing];
    expect([machine.screenWidthInPixels, machine.screenHeightInPixels]).toEqual([width, height]);
    expect(machine.baseClockFrequency).toBe(clockHz);
    expect(machine.runtime!.exports.vic20GetCpuHz()).toBe(clockHz);
    expect(machine.tactsInFrame).toBe(cyclesPerLine * lines);

    // --- A cyan border around a white screen (the KERNAL's $900F, $1B)
    const [, white, , cyan] = vic20Palette();
    const pixels = machine.getPixelBuffer();
    const left = (width - 176) / 2;
    const top = (height - 184) / 2;
    const at = (x: number, y: number) => pixels[y * width + x];
    // --- The last text line is blank but for nothing: the empty screen's corners are white, the dots around them cyan
    const right = left + 175;
    const bottom = top + 183;
    expect([at(left, top), at(right, top), at(left, bottom), at(right, bottom)]).toEqual([white, white, white, white]);
    expect([at(left - 1, top), at(left, top - 1), at(right + 1, bottom), at(right, bottom + 1)]).toEqual([cyan, cyan, cyan, cyan]);
    expect([at(0, 0), at(width - 1, height - 1)]).toEqual([cyan, cyan]);
  });

  it("raises the NMI with RESTORE", async () => {
    const machine = bootMachineToBasic(await createVic20Machine());
    type(machine, "POKE 36879,8\n");
    expect(machine.runtime!.exports.vic20Peek(0x900f)).toBe(8);
    // --- STOP and RESTORE: the KERNAL sets the chips up again and warm-starts BASIC
    machine.setKeyStatus(machine.getKeyCodeSet().RunStop, true);
    machine.setKeyStatus(machine.getKeyCodeSet().Restore, true);
    runMachineFrames(machine, 6);
    machine.setKeyStatus(machine.getKeyCodeSet().Restore, false);
    machine.setKeyStatus(machine.getKeyCodeSet().RunStop, false);
    bootMachineToBasic(machine);
    expect(machine.runtime!.exports.vic20Peek(0x900f)).toBe(0x1b);
  });

  it("types queued lines through the KERNAL's keyboard buffer", async () => {
    const machine = bootMachineToBasic(await createVic20Machine());
    machine.typeText("PRINT 12+3\n");
    runMachineFrames(machine, 30);
    expect(machineScreenText(machine)).toMatch(/PRINT 12\+3\n 15/);
  });

  it("names the ROMs and writes the colour RAM", async () => {
    const machine = bootMachineToBasic(await createVic20Machine());
    expect(machine.getPartition(0xc000)).toBe(VIC20_PARTITION_BASIC);
    expect(machine.getPartition(0xe000)).toBe(VIC20_PARTITION_KERNAL);
    expect(machine.getPartition(0x1000)).toBeUndefined();
    machine.doWriteMemory(0x9601, 0xf5);
    expect(machine.getMemoryPartition(VIC20_PARTITION_COLOR)[0x201]).toBe(5);
    expect(machine.getRomFlags()).toEqual([false, false, false, false, true, false, true, true]);
  });

  it("runs whole instructions under the debugger", async () => {
    const machine = bootMachineToBasic(await createVic20Machine());
    const context = machine.executionContext;
    context.frameTerminationMode = FrameTerminationMode.DebugEvent;
    context.debugStepMode = DebugStepMode.StepInto;
    const before = machine.tacts;
    machine.executeMachineFrame();
    const { tacts, pc } = machine.getCpuState();
    expect(tacts - before).toBeGreaterThanOrEqual(2);
    expect(tacts - before).toBeLessThanOrEqual(14); // --- the instruction the frame ended in, and the step
    expect(pc).toBe(machine.pc);
    expect(machine.getAudioSamples()).toEqual([]);
  });

  it("runs the New Project template's program, put into memory by hand (Run comes with step 9k)", async () => {
    const template = join(__dirname, "../../src/public/project-templates/vic20/default/code/code.k6502.asm");
    const output = await new M6502Assembler().compile(readFileSync(template, "utf8"));
    expect(output.errors).toEqual([]);
    const machine = bootMachineToBasic(await createVic20Machine());
    let end = 0;
    for (const { startAddress, emittedCode } of output.segments) {
      emittedCode.forEach((byte, i) => machine.doWriteMemory(startAddress + i, byte));
      end = Math.max(end, startAddress + emittedCode.length);
    }
    // --- BASIC's variables start after the program (VARTAB, $2D)
    machine.doWriteMemory(0x2d, end & 0xff);
    machine.doWriteMemory(0x2e, end >> 8);
    machine.typeText("RUN\n");
    runMachineFrames(machine, 30);
    expect(machineScreenText(machine)).toContain("WELCOME TO KLIVE IDE\nON THE VIC-20\n");
  });

  it("refuses to run code until step 9k", async () => {
    const machine = await createVic20Machine();
    await expect(machine.getCodeInjectionFlow("vic20")).rejects.toThrow(/does not run code/);
  });
});
