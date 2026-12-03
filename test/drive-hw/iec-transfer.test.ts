import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { M6502Assembler, M6502AssemblerOptions } from "@main/m6502-compiler/m6502-assembler";
import { createC64Session } from "../harness/c64";

/*
 * The serial bus's timing (DRIVE_1541.md step 6g): a cycle-exact two-bit transfer, as fast loaders do it (Klive's own
 * code in `iec-transfer/`). The C64 pulls ATN for 8 cycles and reads $DD00 in four 8-cycle slots from 14 cycles after
 * its ATN write; the drive polls ATN and writes each pair to $1800 in 8-cycle slots from 6 cycles after the read that
 * saw it. The slots leave about a cycle either way, so the bytes arrive only if the drive sees the C64's lines a
 * drive cycle late, as on real drives (VICE's `drive/iecdelay`: a C64 -> drive -> C64 round trip of 2.72-3.01 us on
 * real 1541s, 2.95 us on x64sc, 2.94 us on Klive; 1.94 us without the delay, when about one byte in twenty lost a
 * slot).
 */

/** The code bytes of a `.k6502.asm` file, the address of its first segment and its labels (lowercase, as the assembler keeps them) */
async function assemble(name: string): Promise<{ start: number; code: Uint8Array; symbols: Record<string, number> }> {
  const output = await new M6502Assembler().compileFile(join(__dirname, "iec-transfer", name), new M6502AssemblerOptions());
  const errors = output.errors.filter(e => !e.isWarning);
  if (errors.length) throw new Error(errors.map(e => `${e.line}: ${e.message}`).join("; "));
  const segment = output.segments[0];
  const symbols: Record<string, number> = {};
  for (const [symbol, info] of Object.entries(output.symbols)) {
    const value = (info as any).value?.value;
    if (typeof value === "number") symbols[symbol] = value;
  }
  return { start: segment.startAddress, code: Uint8Array.from(segment.emittedCode), symbols };
}

/** The byte four raw $DD00 reads carry: per slot, DATA low is bit 0, CLK low bit 1 of the pair */
function decode(reads: Uint8Array): number {
  let value = 0;
  for (let slot = 0; slot < 4; slot++) {
    const pair = ((reads[slot] >> 7) & 1 ? 0 : 1) | ((reads[slot] >> 6) & 1 ? 0 : 2);
    value |= pair << (slot * 2);
  }
  return value;
}

describe("The serial bus's timing", () => {
  it("carries 256 bytes through a cycle-exact two-bit transfer", async () => {
    const drive = await assemble("drive.k6502.asm");
    const host = await assemble("host.k6502.asm");
    const c64 = createC64Session();
    c64.bootToBasic();
    // --- The drive's code into its RAM, started by M-E (it never returns to the DOS)
    const ram = new Uint8Array((c64.x.memory as WebAssembly.Memory).buffer, c64.x.c64DriveRamPtr(), 0x800);
    ram.set(drive.code, drive.start);
    c64.typeText('OPEN15,8,15,"M-E"+CHR$(0)+CHR$(5)\n');
    c64.runUntil(() => c64.x.c64GetDrivePc() >= drive.start && c64.x.c64GetDrivePc() < 0x0600, { maxFrames: 200 }, "the drive's code");
    // --- The C64's side
    c64.poke(host.start, host.code);
    c64.typeText("SYS49152\n");
    // --- The drive's PC is reported inside an instruction: Done's JMP is three bytes
    const atDone = () => c64.x.c64GetDrivePc() - drive.symbols.done < 3 && c64.x.c64GetDrivePc() >= drive.symbols.done;
    c64.runUntil(atDone, { maxFrames: 200 }, "the drive's last byte");
    c64.runFrames(5);
    const reads = c64.ram.subarray(host.symbols.reads, host.symbols.reads + 1024);
    const received = Array.from({ length: 256 }, (_, n) => decode(reads.subarray(n * 4, n * 4 + 4)));
    const wrong = received.map((value, n) => (value === n ? "" : `${n}->${value}`)).filter(s => s);
    expect(wrong).toEqual([]);
  });
});
