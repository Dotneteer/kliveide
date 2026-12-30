import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { M6502Assembler, M6502AssemblerOptions } from "@main/m6502-compiler/m6502-assembler";
import { ExpressionValue } from "@main/compiler-common/expressions";
import { encodeGcr, sectorOffset } from "@emu/machines/commodore/D64File";

import { testDisk } from "../drive-hw/test-disk";
import { createVic20Session, VIC20_RAM } from "../harness/vic20";

/*
 * Klive's own fast loader on the VIC-20 (`dev/plans/commodore/VIC20.md` step 9h): the drive's side is the C64 test's, unchanged
 * (`../drive-hw/fast-loader/drive.k6502.asm`), the VIC-20's is its own. The drive sends two bits every 8 of its cycles and
 * the computer reads each pair within about a cycle, so the bytes arrive only if the drive runs at its true rate against
 * this machine's clock: 1 / 1.108 on PAL, 1 / 1.023 on NTSC.
 */

const TRACK = 17;
const SECTORS = [0, 5, 10, 15];
const READS = 0x4000;

async function assemble(name: string, pal: boolean): Promise<{ start: number; code: Uint8Array; symbols: Record<string, number> }> {
  const options = new M6502AssemblerOptions();
  if (pal) options.predefinedSymbols["PAL"] = new ExpressionValue(true);
  const output = await new M6502Assembler().compileFile(join(__dirname, "../drive-hw/fast-loader", name), options);
  expect(output.errors.filter((e) => !e.isWarning).map((e) => `${e.line}: ${e.message}`)).toEqual([]);
  const symbols: Record<string, number> = {};
  for (const [symbol, info] of Object.entries(output.symbols)) {
    const value = (info as any).value?.value;
    if (typeof value === "number") symbols[symbol] = value;
  }
  return { start: output.segments[0].startAddress, code: Uint8Array.from(output.segments[0].emittedCode), symbols };
}

/** The byte four raw $911F reads carry: per slot, DATA low (PA1) is bit 0 of the pair, CLK low (PA0) bit 1 */
function decode(reads: Uint8Array): number {
  let value = 0;
  for (let slot = 0; slot < 4; slot++) value |= ((reads[slot] & 0x02 ? 0 : 1) | (reads[slot] & 0x01 ? 0 : 2)) << (slot * 2);
  return value;
}

describe("Klive's fast loader on the VIC-20", () => {
  it.each(["pal", "ntsc"] as const)("reads sectors with its own GCR loop and sends them over the two-bit transfer (%s)", async (model) => {
    const disk = testDisk();
    const [id1, id2] = disk.subarray(sectorOffset(18, 0) + 0xa2);
    const drive = await assemble("drive.k6502.asm", model === "pal");
    const host = await assemble("host-vic20.k6502.asm", model === "pal");
    const vic = createVic20Session(model, VIC20_RAM.blk1 | VIC20_RAM.blk2 | VIC20_RAM.blk3).mountD64(disk).bootToBasic();
    // --- The DOS reads the disk's ID first, or its read job ends in 29, DISK ID MISMATCH
    vic.command('OPEN15,8,15,"I"').untilDriveIdle();
    const ram = new Uint8Array(vic.x.memory.buffer, vic.x.vic20DriveRamPtr(), 0x800);
    ram.set(drive.code, drive.start);
    SECTORS.forEach((sector, n) => {
      ram.set(encodeGcr([0x08, sector ^ TRACK ^ id2 ^ id1, sector, TRACK, id2, id1, 0x0f, 0x0f]), drive.symbols.headers + n * 10);
    });
    const drivePc = () => vic.x.vic20GetDrivePc();
    vic.typeText('PRINT#15,"M-E"+CHR$(0)+CHR$(5)\n');
    vic.runUntil(() => drivePc() >= drive.start && drivePc() < 0x0800, { maxFrames: 200 }, "the drive's code");
    vic.poke(host.start, host.code);
    vic.typeText(`SYS${host.start}\n`);
    vic.runUntil(() => drivePc() - drive.symbols.done < 3 && drivePc() >= drive.symbols.done, { maxFrames: 600 }, "the drive's last block");
    vic.runFrames(5);
    SECTORS.forEach((sector, n) => {
      const reads = vic.ram.subarray(READS + n * 1300, READS + (n + 1) * 1300);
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
