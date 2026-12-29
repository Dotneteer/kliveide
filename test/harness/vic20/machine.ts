import { readFileSync } from "node:fs";
import { join } from "node:path";

import { DebugStepMode } from "@emu/abstractions/DebugStepMode";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import type { MachineConfigSet } from "@common/machines/info-types";
import { MI_VIC20 } from "@common/machines/constants";
import { Vic20WasmV2Machine } from "@emu/machines/commodore/vic20/Vic20WasmV2Machine";
import { readWasmLayout } from "@emu/machines/state/wasmLayout";
import { VIC20_MODELS } from "@emu/machines/commodore/vic20/vic20Profiles";

import { KERNAL_KEY_WAIT } from "./session";

/*
 * The VIC-20's IDE host (`Vic20WasmV2Machine`) on the harness's core, with the bundled ROMs read from the repository:
 * the machine the emulator runs, for tests of what the host adds to the core. `Vic20Session` (session.ts) drives the
 * bare core instead. Read README.md.
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildVic20Wasm } = require("../../../dev/scripts/build-vic20-wasm.cjs");

const ROMS = join(__dirname, "../../../src/public/roms");

class HarnessVic20Machine extends Vic20WasmV2Machine {
  constructor(config: MachineConfigSet, modelId?: string) {
    super(MI_VIC20, VIC20_MODELS.find((m) => m.modelId === modelId), config, undefined, {
      readArtifact: async () => readFileSync(buildVic20Wasm().output)
    });
  }

  /** Reads the shipped file and records it under the path the app's loader uses */
  protected override async loadRomFromResource(romName: string): Promise<Uint8Array> {
    return this.recordLoadedRom(`roms/${romName}.rom`, new Uint8Array(readFileSync(join(ROMS, `${romName}.rom`))));
  }
}

/** The VIC-20's IDE host on the real core and ROMs, powered on; `modelId` picks a model (`vic20Profiles.ts`), PAL by default */
export async function createVic20Machine(config: MachineConfigSet = {}, modelId?: string): Promise<Vic20WasmV2Machine> {
  const machine = new HarnessVic20Machine(config, modelId);
  await machine.setup();
  return machine;
}

/** Runs plain frames (no debugger) */
export function runMachineFrames(machine: Vic20WasmV2Machine, frames: number): void {
  const context = machine.executionContext;
  for (let i = 0; i < frames; i++) {
    context.frameTerminationMode = FrameTerminationMode.Normal;
    context.debugStepMode = DebugStepMode.NoDebug;
    machine.executeMachineFrame();
  }
}

/** Runs plain frames until the KERNAL waits for a key under READY */
export function bootMachineToBasic(machine: Vic20WasmV2Machine, maxFrames = 300): Vic20WasmV2Machine {
  for (let i = 0; i < maxFrames; i++) {
    runMachineFrames(machine, 1);
    const waiting = machine.pc >= KERNAL_KEY_WAIT.from && machine.pc <= KERNAL_KEY_WAIT.to && machine.doReadMemory(0xc6) === 0;
    if (waiting && machineScreenText(machine).includes("READY.")) return machine;
  }
  throw new Error(`The VIC-20 did not reach READY in ${maxFrames} frames (PC $${machine.pc.toString(16)})`);
}

/** The screen's text, 23 lines of 22 characters: capitals, digits and signs; anything else is a space */
export function machineScreenText(machine: Vic20WasmV2Machine): string {
  // --- The KERNAL keeps the screen's page in $0288
  const start = machine.doReadMemory(0x288) << 8;
  return Array.from({ length: 23 }, (_, row) =>
    Array.from({ length: 22 }, (_, column) => {
      const code = machine.doReadMemory(start + row * 22 + column) & 0x7f;
      return code >= 1 && code <= 26 ? String.fromCharCode(code + 64) : code >= 32 && code < 64 ? String.fromCharCode(code) : " ";
    })
      .join("")
      .trimEnd()
  ).join("\n");
}

/**
 * The machine's state for a comparison: a state file's image without the C stack below its pointer, which between calls
 * holds only what finished calls left there (`wasmLayout.ts`). Runs in and out of the debug loop leave different bytes
 */
export function machineImage(machine: Vic20WasmV2Machine): Uint8Array {
  const { image } = machine.saveMachineState();
  const stack = readWasmLayout(machine.runtime!.module)!.stack!;
  return image.fill(0, stack.address, stack.address + stack.size);
}
