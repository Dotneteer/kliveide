import { describe, expect, it } from "vitest";

import {
  KERNAL_LONG,
  KERNAL_MEDIUM,
  KERNAL_SHORT,
  TAP_PLATFORM_VIC20,
  cbmBlockPayload,
  decodeCbmTape,
  isTapProblem,
  kernalTap,
  kernalTapePulses,
  readTap,
  tapData,
  tapDuration,
  tapPulses,
  writeTap,
  type TapImage
} from "@emu/machines/commodore/TapFile";

/*
 * Commodore TAP images (`dev/plans/commodore/IDE_INTEGRATION.md` step 7m): the header, v0 and v1 pulses, the
 * refusals, and the KERNAL format the export writes. `test/c64-hw/tape-*.test.ts` plays and records them on the core.
 */

function header(signature: string, version: number, platform = 0, length = 0): Uint8Array {
  const file = new Uint8Array(20);
  for (let i = 0; i < 12; i++) file[i] = signature.charCodeAt(i);
  file[12] = version;
  file[13] = platform;
  file[16] = length & 0xff;
  return file;
}

describe("TAP files", () => {
  it("writes and reads back a v1 TAP", () => {
    const data = Uint8Array.from([0x30, 0x42, 0x00, 0x10, 0x27, 0x00]);
    const image = readTap(writeTap(data, { video: 1 })) as TapImage;
    expect(image.version).toBe(1);
    expect(image.video).toBe(1);
    expect(Array.from(image.data)).toEqual(Array.from(data));
    expect(tapPulses(image.data, 1)).toEqual([384, 528, 10000]);
    expect(tapDuration(image)).toBe(384 + 528 + 10000);
  });

  it("plays v0's $00 as a pulse of 256 units", () => {
    expect(tapPulses(Uint8Array.from([0x30, 0x00, 0x30]), 0)).toEqual([384, 2048, 384]);
  });

  it("writes a pulse outside one byte as $00 and its length in cycles", () => {
    expect(Array.from(tapData([384, 4, 2048, 327128]))).toEqual([0x30, 0, 4, 0, 0, 0, 0x00, 0x08, 0, 0, 0xd8, 0xfd, 0x04]);
  });

  it("reads a tape for the computer it was made for, and says whose it is", () => {
    const tape = writeTap(Uint8Array.of(0x30), { platform: TAP_PLATFORM_VIC20, video: 1 });
    expect(readTap(tape)).toBe("platform");
    expect(readTap(tape, TAP_PLATFORM_VIC20)).toMatchObject({ platform: TAP_PLATFORM_VIC20, video: 1 });
    expect(readTap(writeTap(Uint8Array.of(0x30)), TAP_PLATFORM_VIC20)).toBe("platform");
  });

  it("refuses what the C64's Datasette does not play", () => {
    expect(readTap(Uint8Array.from([1, 2, 3]))).toBe("notTap");
    expect(readTap(header("NOT-A-TAPE!!", 1))).toBe("notTap");
    expect(readTap(header("C64-TAPE-RAW", 2))).toBe("version");
    expect(readTap(header("C64-TAPE-RAW", 1, 1))).toBe("platform");
    expect(readTap(header("C16-TAPE-RAW", 1, 2))).toBe("platform");
    expect(readTap(header("C64-TAPE-RAW", 1, 0, 10))).toBe("truncated");
    expect(isTapProblem(readTap(header("C64-TAPE-RAW", 0)))).toBe(false);
  });

  it("plays the data the file has when its length says more", () => {
    const file = writeTap(Uint8Array.from([0x30, 0x30]));
    file[16] = 200;
    expect((readTap(file) as TapImage).data).toHaveLength(2);
  });
});

describe("the KERNAL's format", () => {
  const prg = Uint8Array.from([0x00, 0xc0, 1, 2, 3]);

  it("writes a header and a data block, each twice, that read back with their checksums", () => {
    const blocks = decodeCbmTape(kernalTapePulses(prg, "name"));
    expect(blocks).toHaveLength(4);
    const payloads = blocks.map((block) => cbmBlockPayload(block));
    expect(payloads[0]).toEqual(payloads[1]);
    expect(payloads[2]).toEqual([1, 2, 3]);
    expect(payloads[3]).toEqual([1, 2, 3]);
    // --- Type 3 (to its own address), $C000-$C003, the name in PETSCII's upper case
    expect(payloads[0]!.slice(0, 5)).toEqual([0x03, 0x00, 0xc0, 0x03, 0xc0]);
    expect(String.fromCharCode(...payloads[0]!.slice(5, 21))).toBe("NAME            ");
    expect(payloads[0]).toHaveLength(192);
    expect(blocks[0].bytes.slice(0, 9)).toEqual([0x89, 0x88, 0x87, 0x86, 0x85, 0x84, 0x83, 0x82, 0x81]);
    expect(blocks[1].bytes.slice(0, 9)).toEqual([9, 8, 7, 6, 5, 4, 3, 2, 1]);
  });

  it("writes a program at $0801 as relocatable (type 1), as SAVE writes BASIC", () => {
    const blocks = decodeCbmTape(kernalTapePulses(Uint8Array.from([0x01, 0x08, 0, 0]), "B"));
    expect(cbmBlockPayload(blocks[0])![0]).toBe(1);
  });

  it("uses three pulse lengths a v1 TAP holds exactly", () => {
    for (const cycles of [KERNAL_SHORT, KERNAL_MEDIUM, KERNAL_LONG]) expect(cycles % 8).toBe(0);
    const image = readTap(kernalTap(prg, "x")) as TapImage;
    expect(tapPulses(image.data, 1)).toEqual(kernalTapePulses(prg, "x"));
  });

  it("finds no block where a parity bit is wrong", () => {
    const pulses = kernalTapePulses(prg, "x");
    // --- The first byte's parity pair starts 18 pulses after the leader's marker
    const firstMarker = pulses.indexOf(KERNAL_LONG);
    const at = firstMarker + 2 + 16;
    [pulses[at], pulses[at + 1]] = [pulses[at + 1], pulses[at]];
    const blocks = decodeCbmTape(pulses);
    expect(blocks[0].parityErrors).toBe(1);
    expect(cbmBlockPayload(blocks[0])).toBeUndefined();
  });
});
