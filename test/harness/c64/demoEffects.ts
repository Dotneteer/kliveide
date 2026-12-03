import { join } from "node:path";

import { M6502Assembler, M6502AssemblerOptions } from "@main/m6502-compiler/m6502-assembler";
import { type C64Session, createC64Session } from "./session";
import { vicePicture } from "./viceTestprogs";

/*
 * The demo-effect programs (`test/c64-hw/effects/*.k6502.asm`, Klive's own code; COMMODORE_PLAN.md Phase 4d,
 * C64.md §4 "Proof"): each is assembled by Klive's 6502 assembler into a PRG with a BASIC SYS line, autostarted
 * as VICE's inject mode does, and run until it writes its exit code to the debug cartridge ($D7FF). The same
 * PRG runs in VICE x64sc (`-debugcart -exitscreenshot`), so both stop at the same point of the program.
 */

export const EFFECTS_FOLDER = join(__dirname, "../../c64-hw/effects");

export type AssembledPrg = { prg: Uint8Array; symbols: Record<string, number> };

/** Assembles an effect's source into a PRG: the load address, then every byte from the lowest to the highest */
export async function assemblePrg(file: string): Promise<AssembledPrg> {
  const output = await new M6502Assembler().compileFile(file, new M6502AssemblerOptions());
  const errors = output.errors.filter(e => !e.isWarning);
  if (errors.length) {
    throw new Error(`${file}: ${errors.map(e => `${e.line}: ${e.errorCode} ${e.message}`).join("; ")}`);
  }
  // --- Unrolled code is long: a segment running into the next one (sprite data, say) is an error
  const sorted = [...output.segments].sort((a, b) => a.startAddress - b.startAddress);
  for (let i = 1; i < sorted.length; i++) {
    const end = sorted[i - 1].startAddress + sorted[i - 1].emittedCode.length;
    if (end > sorted[i].startAddress) {
      throw new Error(`${file}: the segment at $${sorted[i - 1].startAddress.toString(16)} runs into $${sorted[i].startAddress.toString(16)}`);
    }
  }
  const start = Math.min(...output.segments.map(s => s.startAddress));
  const end = Math.max(...output.segments.map(s => s.startAddress + s.emittedCode.length));
  const prg = new Uint8Array(end - start + 2);
  prg[0] = start & 0xff;
  prg[1] = start >> 8;
  for (const segment of output.segments) prg.set(segment.emittedCode, segment.startAddress - start + 2);
  const symbols: Record<string, number> = {};
  for (const [name, info] of Object.entries(output.symbols)) {
    const value = (info as any).value?.value;
    if (typeof value === "number") symbols[name] = value;
  }
  return { prg, symbols };
}

/** Boots the chip's machine to READY and autostarts `prg` with the debug cartridge on; it has not run yet */
export function startPrg(prg: Uint8Array, chip: number, skew = 0, core?: WebAssembly.Module): C64Session {
  const c64 = createC64Session(chip, core);
  c64.bootToBasic({ maxFrames: 400 });
  if (skew) c64.runCycles(skew);
  c64.x.c64SetDebugCart(1);
  c64.autostartPrg(prg);
  return c64;
}

/** Runs `prg` to its debug-cartridge exit (`maxCycles` from the start) and returns the machine there */
export function runPrgToExit(prg: Uint8Array, chip: number, maxCycles = 20_000_000, skew = 0): C64Session {
  const c64 = startPrg(prg, chip, skew);
  for (let left = maxCycles; left > 0 && !c64.x.c64GetDebugExit(); ) left -= c64.x.c64RunUntilExit(Math.min(left, 5_000_000));
  const exit = c64.x.c64GetDebugExit();
  if (!exit) throw new Error(`no exit in ${maxCycles} cycles`);
  if ((exit & 0xff) !== 0) throw new Error(`exit code $${(exit & 0xff).toString(16)}`);
  return c64;
}

/** The picture at the exit, framed as VICE's PAL screenshots: 384 x 272 colour indices */
export function effectPicture(c64: C64Session): Uint8Array {
  const covered = new Uint8Array(384 * 272);
  const picture = vicePicture(c64, 384, 272, 35, covered);
  if (covered.includes(0)) throw new Error("the frame does not cover the whole picture (a PAL chip is needed)");
  return picture;
}
