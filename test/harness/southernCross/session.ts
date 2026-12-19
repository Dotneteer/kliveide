import { readFileSync } from "node:fs";
import { join } from "node:path";

import { MI_SOUTHERN_CROSS } from "@common/machines/constants";
import { ScWasmV2Machine } from "@emu/machines/southernCross/ScWasmV2Machine";
import { SC_MODELS, SC_MON_DISBUF } from "@emu/machines/southernCross/scMachineInfo";
import { ScKeyCode } from "@emu/machines/southernCross/ScKeyCode";

import { buildCoreOnce } from "../coreBuild";
import { TrainerTestSession, type RunLimit } from "../trainer/trainerSession";
import { buildScWasm, productionOutput } from "../../../dev/scripts/build-sc-wasm.cjs";

export const REPO_ROOT = join(__dirname, "../../..");
const ROMS = join(REPO_ROOT, "src/public/roms");

/** The monitor's seven-segment font for 0-F (SCM 1.8 at 040Bh; RP §10) */
export const SC_FONT = [
  0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f, 0x77, 0x7c, 0x39, 0x5e, 0x79, 0x71
] as const;

export { type RunLimit };

class HarnessScMachine extends ScWasmV2Machine {
  constructor() {
    super(MI_SOUTHERN_CROSS, SC_MODELS[0], undefined, undefined, {
      artifactName: "harness-sc.wasm",
      readArtifact: async () => readFileSync(productionOutput)
    });
  }

  /** Reads the shipped file and records it under the path the app's loader uses, for `getRomSources` */
  protected override async loadRomFromResource(romName: string): Promise<Uint8Array> {
    return this.recordLoadedRom(`roms/${romName}.rom`, new Uint8Array(readFileSync(join(ROMS, `${romName}.rom`))));
  }
}

/** Creates a Southern Cross on the real WASM core with the real monitor ROM, powered on. Builds the core once per test process. */
export async function createScSession(): Promise<ScTestSession> {
  buildCoreOnce(productionOutput, buildScWasm);
  const machine = new HarnessScMachine();
  await machine.setup();
  return new ScTestSession(machine);
}

/**
 * Scripts one real Southern Cross (the WASM core) from a vitest test: run frames, to an address or by
 * instruction, read memory, ports and the latches, and read the monitor's display buffer. See README.md.
 * Running, debugging, memory and the keypad are the trainers' shared session (`../trainer/trainerSession.ts`).
 */
export class ScTestSession extends TrainerTestSession<ScWasmV2Machine> {
  /** The address of monitor system call `n`, from its table at 0100h (RP §10) */
  systemCall(n: number): number {
    return this.peek(0x0100 + 2 * n) | (this.peek(0x0101 + 2 * n) << 8);
  }

  // ==========================================================================================
  // Memory, ports and the latches

  get segmentLatch(): number {
    return this.machine.segmentLatch;
  }

  get scanLatch(): number {
    return this.machine.scanLatch;
  }

  /** Port 86h as the CPU reads it (no side effects): code, DA (bit 5), pull-up, RX */
  get keyBuffer(): number {
    return this.wasm.scReadPort(0x86);
  }

  // ==========================================================================================
  // The keypad (plan §3.3)

  /** Presses keys by their legends: hex digits, and `Fn`, `AD`, `+`, `-` as words separated by spaces */
  keys(sequence: string): this {
    const names: Record<string, number> = { FN: ScKeyCode.Fn, AD: ScKeyCode.Ad, "+": ScKeyCode.Plus, "-": ScKeyCode.Minus };
    for (const word of sequence.trim().split(/\s+/)) {
      const named = names[word.toUpperCase()];
      if (named !== undefined) this.press(named);
      else for (const ch of word) this.press(parseInt(ch, 16));
    }
    return this;
  }

  /** The monitor's display buffer, leftmost digit first (DISBUF+5 down to DISBUF+0) */
  displayBuffer(): number[] {
    return [5, 4, 3, 2, 1, 0].map((i) => this.peek(SC_MON_DISBUF + i));
  }

  /** The display buffer as hex digits, leftmost first; `?` for a pattern that is no digit (dp ignored) */
  displayText(): string {
    return this.displayBuffer()
      .map((pattern) => {
        const digit = SC_FONT.indexOf((pattern & 0x7f) as (typeof SC_FONT)[number]);
        return digit < 0 ? "?" : digit.toString(16).toUpperCase();
      })
      .join("");
  }
}
