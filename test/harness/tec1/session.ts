import { readFileSync } from "node:fs";
import { join } from "node:path";

import { MC_TEC1_CLOCK, MC_TEC1_EXP_RAM, MC_TEC1_MONITOR, MI_TEC1 } from "@common/machines/constants";
import type { MachineConfigSet } from "@common/machines/info-types";
import { Tec1WasmV2Machine } from "@emu/machines/tec1/Tec1WasmV2Machine";
import { TEC1_MODELS, type Tec1ModelId } from "@emu/machines/tec1/tec1MachineInfo";
import { Tec1KeyCode } from "@emu/machines/tec1/Tec1KeyCode";
import { tec1MonitorFor, type Tec1MonitorId } from "@common/tec1/monitors";
import { TEC1_MON_SELECT } from "@emu/machines/machine-props";

import { buildCoreOnce } from "../coreBuild";
import { decodeDigits, TrainerTestSession, type RunLimit } from "../trainer/trainerSession";
import { buildTec1Wasm, productionOutput } from "../../../dev/scripts/build-tec1-wasm.cjs";

export const REPO_ROOT = join(__dirname, "../../..");
const ROMS = join(REPO_ROOT, "src/public/roms");

/**
 * MON-1's seven-segment font for 0-F (HEXSEGTBL at 015Fh, JHL `mon1.asm`; RP §5): segment bits a0 f1 g2 b3 dp4
 * c5 e6 d7. The same font is in MON-1A, 1B and SCM's TEC-1F build.
 */
export const TEC1_FONT = [
  0xeb, 0x28, 0xcd, 0xad, 0x2e, 0xa7, 0xe7, 0x29, 0xef, 0x2f, 0x6f, 0xe6, 0xc3, 0xec, 0xc7, 0x47
] as const;
/** The decimal point's bit in the segment latch */
export const TEC1_DP = 0x10;
/** The segment latch's bit of each panel segment a, b, c, d, e, f, g, dp (`tec1-display.c`) */
const PANEL_TO_LATCH = [0, 3, 5, 7, 6, 1, 2, 4];

export type Tec1SessionOptions = {
  model?: Tec1ModelId;
  monitor?: Tec1MonitorId;
  clock?: number;
  expansionRam?: boolean;
  /** The 2732's MON SELECT switch: true (the default) is MON-1B, false MON-2 */
  monSelect?: boolean;
  /** Extra machine configuration (a JMON file, ...) */
  config?: MachineConfigSet;
};

class HarnessTec1Machine extends Tec1WasmV2Machine {
  constructor(options: Tec1SessionOptions) {
    const model = TEC1_MODELS.find((m) => m.modelId === (options.model ?? "tec1d"))!;
    const config: MachineConfigSet = { ...options.config };
    if (options.monitor) config[MC_TEC1_MONITOR] = options.monitor;
    if (options.clock) config[MC_TEC1_CLOCK] = options.clock;
    if (options.expansionRam) config[MC_TEC1_EXP_RAM] = true;
    super(MI_TEC1, model, config, undefined, {
      artifactName: "harness-tec1.wasm",
      readArtifact: async () => readFileSync(productionOutput)
    });
    if (options.monSelect === false) this.setMachineProperty(TEC1_MON_SELECT, false);
  }

  /** Reads the shipped file and records it under the path the app's loader uses, for `getRomSources` */
  protected override async loadRomFromResource(romName: string): Promise<Uint8Array> {
    return this.recordLoadedRom(`roms/${romName}.rom`, new Uint8Array(readFileSync(join(ROMS, `${romName}.rom`))));
  }

  /** A user's ROM file, read from disk */
  protected override async loadRomFromFile(filename: string): Promise<Uint8Array> {
    return this.recordLoadedRom(filename, new Uint8Array(readFileSync(filename)));
  }
}

/** Creates a TEC-1 on the real WASM core with a real monitor ROM, powered on. Builds the core once per test process. */
export async function createTec1Session(options: Tec1SessionOptions = {}): Promise<Tec1TestSession> {
  buildCoreOnce(productionOutput, buildTec1Wasm);
  const machine = new HarnessTec1Machine(options);
  await machine.setup();
  return new Tec1TestSession(machine);
}

/**
 * Scripts one real TEC-1 (the WASM core) from a vitest test: run frames, to an address or by instruction, read
 * memory, ports and the latches, press keys, and read the monitor's display buffer. See README.md.
 */
export class Tec1TestSession extends TrainerTestSession<Tec1WasmV2Machine> {
  get digitLatch(): number {
    return this.machine.digitLatch;
  }

  get segmentLatch(): number {
    return this.machine.segmentLatch;
  }

  /** Port 0 as the CPU reads it (no side effects) */
  get keys(): number {
    return this.core.ReadPort(0x00);
  }

  /** The monitor's key loop (Run's recipe), where it waits for a key */
  get keyLoop(): number {
    const run = tec1MonitorFor(this.machine.modelId, this.machine.activeMonitorId).run;
    if (!run) throw new Error(`No key loop is known for ${this.machine.activeMonitorId}`);
    return run.keyLoop;
  }

  /** Boots to the monitor's key loop */
  bootToPrompt(limit: RunLimit = { maxFrames: 200 }): this {
    return this.runTo(this.keyLoop, limit);
  }

  /** Presses keys by their legends: hex digits, and `AD`, `GO`, `+`, `-` as words separated by spaces */
  keysIn(sequence: string): this {
    const names: Record<string, number> = { AD: Tec1KeyCode.Ad, GO: Tec1KeyCode.Go, "+": Tec1KeyCode.Plus, "-": Tec1KeyCode.Minus };
    for (const word of sequence.trim().split(/\s+/)) {
      const named = names[word.toUpperCase()];
      if (named !== undefined) this.press(named);
      else for (const ch of word) this.press(parseInt(ch, 16));
    }
    return this;
  }

  /**
   * What the panel shows, leftmost digit first, under any monitor: each digit's lit segments (brightness over
   * half) as a segment-latch pattern, decoded through `TEC1_FONT`; `?` for a pattern that is no digit, `.` after
   * a lit point, ` ` for a dark digit
   */
  litText(): string {
    const lights = this.machine.getIndicatorBuffer();
    return [5, 4, 3, 2, 1, 0]
      .map((d) => {
        let latch = 0;
        for (let seg = 0; seg < 8; seg++) if (lights[d * 8 + seg] > 128) latch |= 1 << PANEL_TO_LATCH[seg];
        if (latch === 0) return " ";
        const digit = TEC1_FONT.indexOf((latch & ~TEC1_DP) as (typeof TEC1_FONT)[number]);
        return (digit < 0 ? "?" : digit.toString(16).toUpperCase()) + (latch & TEC1_DP ? "." : "");
      })
      .join("");
  }

  /** MON-1's display buffer (0FF1h-0FF6h), leftmost digit first: DISPLAY+5 down to DISPLAY+0 */
  mon1DisplayBuffer(): number[] {
    return [5, 4, 3, 2, 1, 0].map((i) => this.peek(0x0ff1 + i));
  }

  /** MON-1's display buffer as text: the four address digits, a space, the two data digits */
  displayText(): string {
    const text = decodeDigits(this.mon1DisplayBuffer(), TEC1_FONT, TEC1_DP);
    return `${text.slice(0, 4)} ${text.slice(4)}`;
  }
}

export { type RunLimit };
