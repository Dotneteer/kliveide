import type { TrainerWasmMachine } from "@emu/machines/trainer/TrainerWasmMachine";
import { Z80BoardTestSession, type RunLimit } from "../z80board/boardSession";

/*
 * What the trainer boards' harnesses share beyond a Z80 board's session (`../z80board/boardSession.ts`): the digits and
 * the speaker. A board's session extends it with its latches, its font and its monitor.
 */

export type { RunLimit };

/** Decodes six seven-segment patterns (leftmost first) through a font of 16 patterns; `?` for no digit */
export function decodeDigits(patterns: readonly number[], font: readonly number[], dpMask: number): string {
  return patterns
    .map((pattern) => {
      const digit = font.indexOf(pattern & ~dpMask & 0xff);
      return digit < 0 ? "?" : digit.toString(16).toUpperCase();
    })
    .join("");
}

export class TrainerTestSession<M extends TrainerWasmMachine = TrainerWasmMachine> extends Z80BoardTestSession<M> {
  /** The speaker's level changes so far (`speaker-audio.c`) */
  speakerEdges(): number {
    return this.machine.wasmV2Runtime!.core.GetSpeakerEdges() >>> 0;
  }
}
