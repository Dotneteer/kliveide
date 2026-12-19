import { readFileSync } from "node:fs";
import { encodePng } from "@common/imaging/png";
import type { CharacterLcdState } from "@common/frontPanel/frontPanelTypes";
import { TEC1G_LCD_COLUMNS } from "@emu/machines/tec1g/tec1gFrontPanel";
import { join } from "node:path";

import {
  MC_TEC1G_CARD_SD,
  MC_TEC1G_CLOCK,
  MC_TEC1G_MON3_FILE,
  MC_TEC1G_NMI,
  MC_TEC1G_ROM,
  MC_TEC1G_ROM_A14,
  MC_TEC1G_ROM_A15,
  MC_TEC1G_U9,
  MI_TEC1G
} from "@common/machines/constants";
import type { MachineConfigSet } from "@common/machines/info-types";
import { Tec1gWasmV2Machine } from "@emu/machines/tec1g/Tec1gWasmV2Machine";
import { TEC1G_MODELS, type Tec1gNmiSource, type Tec1gU9Content } from "@emu/machines/tec1g/tec1gMachineInfo";
import { Tec1gKeyCode } from "@emu/machines/tec1g/Tec1gKeyCode";
import { tec1gRunRecipe } from "@common/tec1g/monitors";

import { buildCoreOnce } from "../coreBuild";
import { TrainerTestSession, type RunLimit } from "../trainer/trainerSession";
import { buildTec1gWasm, productionOutput } from "../../../dev/scripts/build-tec1g-wasm.cjs";
import { tec1gMon3Path } from "./roms";

export const REPO_ROOT = join(__dirname, "../../..");
const ROMS = join(REPO_ROOT, "src/public/roms");

/**
 * The TEC-1 monitors' seven-segment font for 0-F (MON-1's HEXSEGTBL; the 1G's display is wired as the TEC-1's, RP
 * §5.2, so the same patterns light the same segments). MON3's font is the same (`mon3.z80` SEGTBL, M3 3725).
 */
export const TEC1G_FONT = [
  0xeb, 0x28, 0xcd, 0xad, 0x2e, 0xa7, 0xe7, 0x29, 0xef, 0x2f, 0x6f, 0xe6, 0xc3, 0xec, 0xc7, 0x47
] as const;
export const TEC1G_DP = 0x10;
/** The segment latch's bit of each panel segment a, b, c, d, e, f, g, dp (`tec1-family.h`) */
const PANEL_TO_LATCH = [0, 3, 5, 7, 6, 1, 2, 4];

export type Tec1gSessionOptions = {
  /** The ROM chip (`TEC1G_ROM_CHOICES`); `mon3diags` by default */
  rom?: string;
  /** SW3 and SW4 */
  romA14?: boolean;
  romA15?: boolean;
  clock?: number;
  /** JP1; "none" by default (MON3's setting), "keypad" for the TEC-1's monitors */
  nmi?: Tec1gNmiSource;
  u9?: Tec1gU9Content;
  /** Load the user's MON3 (`.local/tec1g/mon3.rom`, or `TEC1G_MON3`); true by default */
  mon3?: boolean;
  config?: MachineConfigSet;
  /** The GPIO SD card's image (fits the card): the session answers its sector requests from it */
  sdImage?: Tec1gSdImage;
};

/** An SD card image in memory: 512-byte sectors */
export type Tec1gSdImage = {
  sectors: number;
  read(sector: number): Uint8Array;
  write(sector: number, data: Uint8Array): void;
};

/** A blank image of `sectors` sectors, kept sparse */
export function memorySdImage(sectors: number): Tec1gSdImage & { written: Map<number, Uint8Array> } {
  const written = new Map<number, Uint8Array>();
  return {
    sectors,
    written,
    read: (sector) => (written.get(sector) ?? new Uint8Array(512)).slice(),
    write: (sector, data) => {
      written.set(sector, data.slice(0, 512));
    }
  };
}

class HarnessTec1gMachine extends Tec1gWasmV2Machine {
  readonly sdImage?: Tec1gSdImage;

  protected override async loadSdCardInfo(): Promise<void> {
    this.sd.setCardSectors(this.sdImage?.sectors ?? 0);
  }

  constructor(options: Tec1gSessionOptions) {
    const model = TEC1G_MODELS[0];
    const config: MachineConfigSet = { ...options.config };
    if (options.rom) config[MC_TEC1G_ROM] = options.rom;
    if (options.romA14) config[MC_TEC1G_ROM_A14] = true;
    if (options.romA15) config[MC_TEC1G_ROM_A15] = true;
    if (options.clock) config[MC_TEC1G_CLOCK] = options.clock;
    if (options.nmi) config[MC_TEC1G_NMI] = options.nmi;
    if (options.u9) config[MC_TEC1G_U9] = options.u9;
    if (options.mon3 !== false) config[MC_TEC1G_MON3_FILE] = tec1gMon3Path();
    if (options.sdImage) config[MC_TEC1G_CARD_SD] = true;
    super(MI_TEC1G, model, config, undefined, {
      artifactName: "harness-tec1g.wasm",
      readArtifact: async () => readFileSync(productionOutput)
    });
    this.sdImage = options.sdImage;
  }

  protected override async loadRomFromResource(romName: string): Promise<Uint8Array> {
    return this.recordLoadedRom(`roms/${romName}.rom`, new Uint8Array(readFileSync(join(ROMS, `${romName}.rom`))));
  }

  protected override async loadRomFromFile(filename: string): Promise<Uint8Array> {
    return this.recordLoadedRom(filename, new Uint8Array(readFileSync(filename)));
  }
}

/** Creates a TEC-1G on the real WASM core with its real ROMs, powered on. Builds the core once per test process. */
export async function createTec1gSession(options: Tec1gSessionOptions = {}): Promise<Tec1gTestSession> {
  buildCoreOnce(productionOutput, buildTec1gWasm);
  const machine = new HarnessTec1gMachine(options);
  await machine.setup();
  return new Tec1gTestSession(machine);
}

/**
 * Scripts one real TEC-1G (the WASM core) from a vitest test: the trainers' session, with the 1G's latches, its
 * system latch and decoder, and the keypad's Fn. See README.md.
 */
export class Tec1gTestSession extends TrainerTestSession<Tec1gWasmV2Machine> {
  protected override afterFrame(): void {
    this.serveSd();
  }

  /** The SD card's requests, answered from the session's image as the controller answers them from the file */
  serveSd(): void {
    const image = (this.machine as HarnessTec1gMachine).sdImage;
    const sd = this.machine.sd;
    const command = sd.syncFrameCommand();
    if (!command) return;
    if (command.command === "tec1g-sd-info") sd.answerInfo(image?.sectors ?? 0);
    else if (command.command === "tec1g-sd-read") sd.answerRead(image ? image.read(command.sector) : undefined);
    else {
      image?.write(command.sector, command.data);
      sd.answerWrite(!!image);
    }
  }

  get tec1g() {
    return this.machine.tec1g;
  }

  get digitLatch(): number {
    return this.tec1g.GetDigitLatch();
  }

  get segmentLatch(): number {
    return this.tec1g.GetSegmentLatch();
  }

  get systemLatch(): number {
    return this.tec1g.GetSystemLatch();
  }

  /** A port as the CPU would read it, without side effects */
  readPort(port: number): number {
    return this.core.ReadPort(port & 0xffff);
  }

  /** The monitor's key loop (Run's recipe), where it waits for a key */
  get keyLoop(): number {
    const run = tec1gRunRecipe(this.machine.activeMonitorId);
    if (!run) throw new Error(`No key loop is known for ${this.machine.activeMonitorId}`);
    return run.keyLoop;
  }

  bootToPrompt(limit: RunLimit = { maxFrames: 200 }): this {
    return this.runTo(this.keyLoop, limit);
  }

  /** Presses keys by their legends: hex digits, and `AD`, `GO`, `+`, `-` as words separated by spaces */
  keysIn(sequence: string): this {
    const names: Record<string, number> = {
      AD: Tec1gKeyCode.Ad,
      GO: Tec1gKeyCode.Go,
      "+": Tec1gKeyCode.Plus,
      "-": Tec1gKeyCode.Minus
    };
    for (const word of sequence.trim().split(/\s+/)) {
      const named = names[word.toUpperCase()];
      if (named !== undefined) this.press(named);
      else for (const ch of word) this.press(parseInt(ch, 16));
    }
    return this;
  }

  /** What the six digits show, leftmost first, decoded through `TEC1G_FONT` (`?` no digit, ` ` dark, `.` point) */
  litText(): string {
    const lights = this.machine.getIndicatorBuffer();
    return [5, 4, 3, 2, 1, 0]
      .map((d) => {
        let latch = 0;
        for (let seg = 0; seg < 8; seg++) if (lights[d * 8 + seg] > 128) latch |= 1 << PANEL_TO_LATCH[seg];
        if (latch === 0) return " ";
        const digit = TEC1G_FONT.indexOf((latch & ~TEC1G_DP) as (typeof TEC1G_FONT)[number]);
        return (digit < 0 ? "?" : digit.toString(16).toUpperCase()) + (latch & TEC1G_DP ? "." : "");
      })
      .join("");
  }

  /** The LCD's state: its visible cells, CGRAM and display flags (`getCharacterLcdState`) */
  lcdState(): CharacterLcdState {
    const state = this.machine.getCharacterLcdState();
    if (!state) throw new Error("The core is not loaded");
    return state;
  }

  /**
   * The LCD's four lines as text: ASCII 20h-7Dh as itself, any other code as `<xx>` (lower-case hex), so a test reads
   * MON3's A5h dots and F4h omegas exactly
   */
  lcdText(): string[] {
    const { cells } = this.lcdState();
    return [0, 1, 2, 3].map((row) =>
      Array.from({ length: TEC1G_LCD_COLUMNS }, (_, c) => {
        const code = cells[row * TEC1G_LCD_COLUMNS + c];
        return code >= 0x20 && code < 0x7e ? String.fromCharCode(code) : `<${code.toString(16).padStart(2, "0")}>`;
      }).join("")
    );
  }

  /** The LCD controller's status byte as port 04h reads it (BF and the address counter), without side effects */
  get lcdStatus(): number {
    return this.readPort(0x04);
  }

  /** Sends text or bytes to the board's RX at the line's pace; the bytes go out as the machine runs */
  serialSend(data: string | ArrayLike<number>): this {
    const bytes = typeof data === "string" ? Array.from(data, (c) => c.charCodeAt(0)) : data;
    const taken = this.machine.serialSend(bytes);
    if (taken !== bytes.length) throw new Error(`The RX queue took ${taken} of ${bytes.length} bytes`);
    return this;
  }

  /** Runs until every byte sent has gone out on RX (at most `maxFrames`) */
  serialDrain(maxFrames = 2000): this {
    for (let f = 0; f < maxFrames && this.machine.serialPending() > 0; f++) this.runFrames(1);
    if (this.machine.serialPending() > 0) throw new Error("The RX queue did not drain");
    return this;
  }

  /** The text the board sent since the last call: breaks left out, a framing error as `\uFFFD` */
  serialText(): string {
    return this.machine
      .serialReceive()
      .filter((b) => !(b.framingError && b.value === 0))
      .map((b) => (b.framingError ? "\uFFFD" : String.fromCharCode(b.value)))
      .join("");
  }

  /** The panel's display part as a PNG: what `klive run --screenshot` writes */
  panelPng(): Buffer {
    const pixels = this.machine.getPixelBuffer();
    return encodePng(pixels, this.machine.screenWidthInPixels, this.machine.screenHeightInPixels);
  }

  /** Runs a hand-assembled probe at `at` until its final `JR $` (18 FE) */
  probe(code: number[], at = 0x1000, maxInstructions = 10_000): this {
    const end = at + code.length - 2;
    if (code[code.length - 2] !== 0x18 || code[code.length - 1] !== 0xfe) throw new Error("A probe ends with JR $");
    this.poke(at, code);
    this.machine.pc = at;
    for (let i = 0; i < maxInstructions; i++) {
      if (this.machine.pc === end) return this;
      this.step();
    }
    throw new Error(`The probe did not reach its JR $ at ${end.toString(16)}h (PC ${this.machine.pc.toString(16)}h)`);
  }
}

export { type RunLimit };

