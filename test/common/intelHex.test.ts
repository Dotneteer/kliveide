import { describe, expect, it } from "vitest";

import { isIntelHexProblem, readIntelHex, writeIntelHex } from "@common/utils/intelHex";

/** A record with its checksum */
function rec(type: number, offset: number, data: number[]): string {
  const bytes = [data.length, offset >> 8, offset & 0xff, type, ...data];
  const sum = (0x100 - (bytes.reduce((a, b) => a + b, 0) & 0xff)) & 0xff;
  return ":" + [...bytes, sum].map((b) => b.toString(16).toUpperCase().padStart(2, "0")).join("");
}

describe("Intel HEX reader", () => {
  it("merges adjacent records into one segment and splits at gaps", () => {
    const text = [rec(0, 0x2000, [1, 2]), rec(0, 0x2002, [3]), rec(0, 0x2100, [9]), rec(1, 0, [])].join("\r\n");
    const image = readIntelHex(text);
    expect(isIntelHexProblem(image)).toBe(false);
    if (isIntelHexProblem(image)) return;
    expect(image.segments.map((s) => [s.address, Array.from(s.data)])).toEqual([
      [0x2000, [1, 2, 3]],
      [0x2100, [9]]
    ]);
  });

  it("stops at the end-of-file record", () => {
    const image = readIntelHex(`${rec(0, 0x2000, [1])}\n${rec(1, 0, [])}\n\u001a\u001agarbage`);
    expect(isIntelHexProblem(image)).toBe(false);
  });

  it("reads the start address records and the extended segment address", () => {
    const image = readIntelHex([rec(2, 0, [0x01, 0x00]), rec(0, 0x0000, [7]), rec(5, 0, [0, 0, 0x20, 0x10])].join("\n"));
    if (isIntelHexProblem(image)) throw new Error(image.problem);
    expect(image.segments[0].address).toBe(0x1000);
    expect(image.start).toBe(0x2010);
  });

  it("refuses a bad checksum, bad syntax, an unknown type, data above 64K, a clash and no data", () => {
    expect(readIntelHex(":0120000001DD")).toEqual({ problem: "checksum", line: 1 });
    expect(readIntelHex("\nhello")).toEqual({ problem: "syntax", line: 2 });
    expect(readIntelHex(rec(7, 0, []))).toEqual({ problem: "recordType", line: 1 });
    expect(readIntelHex(rec(0, 0xffff, [1, 2]))).toEqual({ problem: "beyond64K", line: 1 });
    expect(readIntelHex([rec(0, 0x2000, [1]), rec(0, 0x2000, [2])].join("\n"))).toEqual({ problem: "overlap", line: 2 });
    expect(readIntelHex(rec(1, 0, []))).toEqual({ problem: "empty" });
  });
});

describe("Intel HEX writer", () => {
  it("writes 16-byte data records, CR LF after each, and the end record", () => {
    const data = Array.from({ length: 20 }, (_, i) => i);
    const text = writeIntelHex([{ address: 0x4000, data }]);
    expect(text.split("\r\n")).toEqual([rec(0, 0x4000, data.slice(0, 16)), rec(0, 0x4010, data.slice(16)), ":00000001FF", ""]);
  });

  it("round-trips through the reader, segments and all", () => {
    const segments = [
      { address: 0x2000, data: [1, 2, 3] },
      { address: 0x8000, data: Array.from({ length: 40 }, (_, i) => (i * 13) & 0xff) }
    ];
    const image = readIntelHex(writeIntelHex(segments));
    if (isIntelHexProblem(image)) throw new Error(image.message ?? "problem");
    expect(image.segments.map((s) => [s.address, Array.from(s.data)])).toEqual(segments.map((s) => [s.address, s.data]));
  });
});
