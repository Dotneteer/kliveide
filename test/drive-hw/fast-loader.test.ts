import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { M6502Assembler, M6502AssemblerOptions } from "@main/m6502-compiler/m6502-assembler";
import { encodeGcr, sectorOffset } from "../../src/emu/machines/commodore/D64File";
import { createC64Session } from "../harness/c64";
import { testDisk } from "./test-disk";

/*
 * A fast loader (DRIVE_1541.md step 6g6; Klive's own code in `fast-loader/`): the drive reads sectors itself, a
 * GCR byte at each BYTE READY (`BVC *`), and sends their raw GCR with the cycle-exact two-bit transfer; the C64 gets
 * exactly the bytes on the disk. It exercises what the published loaders (Krill's, Bitfire, Spindle) rely on: the
 * read logic's byte timing with SO, the drive's own SYNC and header search with interrupts off, and the bus.
 */

const TRACK = 17;
const SECTORS = [0, 5, 10, 15];

async function assemble(name: string): Promise<{ start: number; code: Uint8Array; symbols: Record<string, number> }> {
  const output = await new M6502Assembler().compileFile(join(__dirname, "fast-loader", name), new M6502AssemblerOptions());
  const errors = output.errors.filter((e) => !e.isWarning);
  if (errors.length) throw new Error(errors.map((e) => `${e.line}: ${e.message}`).join("; "));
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

describe("A fast loader", () => {
  it("reads sectors with its own GCR loop and sends them over the two-bit transfer", async () => {
    const disk = testDisk();
    const id1 = disk[sectorOffset(18, 0) + 0xa2];
    const id2 = disk[sectorOffset(18, 0) + 0xa3];
    const drive = await assemble("drive.k6502.asm");
    const host = await assemble("host.k6502.asm");
    expect(drive.start + drive.code.length).toBeLessThanOrEqual(0x0800);
    const c64 = createC64Session();
    c64.mountD64(disk);
    c64.bootToBasic();
    // --- The DOS reads the disk's ID first (I), or its read job ends in 29, DISK ID MISMATCH; the command uses the
    // --- buffers the code goes into, so the code comes after it
    c64.typeText('OPEN15,8,15,"I"\n');
    c64.runFrames(150);
    // --- The drive's code and the headers it looks for, into its RAM; started by M-E
    const ram = new Uint8Array((c64.x.memory as WebAssembly.Memory).buffer, c64.x.c64DriveRamPtr(), 0x800);
    ram.set(drive.code, drive.start);
    SECTORS.forEach((sector, n) => {
      const header = encodeGcr([0x08, sector ^ TRACK ^ id2 ^ id1, sector, TRACK, id2, id1, 0x0f, 0x0f]);
      ram.set(header, drive.symbols.headers + n * 10);
    });
    c64.typeText('PRINT#15,"M-E"+CHR$(0)+CHR$(5)\n');
    c64.runUntil(() => c64.x.c64GetDrivePc() >= drive.start && c64.x.c64GetDrivePc() < 0x0800, { maxFrames: 200 }, "the drive's code");
    c64.poke(host.start, host.code);
    c64.typeText("SYS49152\n");
    const atDone = () => c64.x.c64GetDrivePc() >= drive.symbols.done && c64.x.c64GetDrivePc() - drive.symbols.done < 3;
    c64.runUntil(atDone, { maxFrames: 600 }, "the drive's last block");
    c64.runFrames(5);
    SECTORS.forEach((sector, n) => {
      const reads = c64.ram.subarray(0x2000 + n * 1300, 0x2000 + (n + 1) * 1300);
      const received = Uint8Array.from({ length: 325 }, (_, i) => decode(reads.subarray(i * 4, i * 4 + 4)));
      const data = disk.subarray(sectorOffset(TRACK, sector), sectorOffset(TRACK, sector) + 256);
      const block = new Uint8Array(260);
      block[0] = 0x07;
      block.set(data, 1);
      block[257] = data.reduce((a, b) => a ^ b, 0);
      expect([sector, ...received]).toEqual([sector, ...encodeGcr(block)]);
    });
  });
});
