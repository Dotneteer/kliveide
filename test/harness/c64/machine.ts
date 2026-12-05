import { readFileSync } from "node:fs";
import { join } from "node:path";

import { DebugStepMode } from "@emu/abstractions/DebugStepMode";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import type { MachineConfigSet } from "@common/machines/info-types";
import { MI_C64 } from "@common/machines/constants";
import { C64WasmV2Machine } from "@emu/machines/commodore/c64/C64WasmV2Machine";
import { C64_MODELS } from "@emu/machines/commodore/c64/c64Profiles";

import { KERNAL_KEY_WAIT } from "./session";

/*
 * The C64's IDE host (`C64WasmV2Machine`) on the harness's core, with the bundled ROMs read from the repository:
 * the machine the emulator runs, for tests of what the host adds to the core (the debug loop, code injection,
 * the CLI's runs). `C64Session` (session.ts) drives the bare core instead. Read README.md.
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildC64Wasm } = require("../../../dev/scripts/build-c64-wasm.cjs");

const ROMS = join(__dirname, "../../../src/public/roms");

class HarnessC64Machine extends C64WasmV2Machine {
  constructor(config: MachineConfigSet, modelId?: string) {
    super(MI_C64, C64_MODELS.find((m) => m.modelId === modelId), config, undefined, {
      readArtifact: async () => readFileSync(buildC64Wasm().output)
    });
  }

  /** Reads the shipped file and records it under the path the app's loader uses */
  protected override async loadRomFromResource(romName: string): Promise<Uint8Array> {
    return this.recordLoadedRom(`roms/${romName}.rom`, new Uint8Array(readFileSync(join(ROMS, `${romName}.rom`))));
  }
}

/** The C64's IDE host on the real core and ROMs, powered on (the core is built when it is out of date); `modelId` picks a model (`c64Profiles.ts`), the PAL C64 by default */
export async function createC64Machine(config: MachineConfigSet = {}, modelId?: string): Promise<C64WasmV2Machine> {
  const machine = new HarnessC64Machine(config, modelId);
  await machine.setup();
  return machine;
}

/** Runs plain frames (no debugger) until the KERNAL waits for a key at READY */
export function bootMachineToBasic(machine: C64WasmV2Machine, maxFrames = 300): C64WasmV2Machine {
  const context = machine.executionContext;
  for (let i = 0; i < maxFrames; i++) {
    context.frameTerminationMode = FrameTerminationMode.Normal;
    context.debugStepMode = DebugStepMode.NoDebug;
    machine.executeMachineFrame();
    const pc = machine.pc;
    if (pc >= KERNAL_KEY_WAIT.from && pc <= KERNAL_KEY_WAIT.to && machine.doReadMemory(0xc6) === 0 && screenShowsReady(machine)) {
      return machine;
    }
  }
  throw new Error(`The C64 did not reach READY in ${maxFrames} frames (PC $${machine.pc.toString(16)})`);
}

/** "READY." in screen codes somewhere in the default screen matrix ($0400) */
function screenShowsReady(machine: C64WasmV2Machine): boolean {
  const ready = [18, 5, 1, 4, 25, 46];
  for (let at = 0x0400; at < 0x07e8 - ready.length; at++) {
    if (ready.every((code, i) => machine.doReadMemory(at + i) === code)) return true;
  }
  return false;
}
