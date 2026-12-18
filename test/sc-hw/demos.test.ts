import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

import type { CodeToInject } from "@common/abstractions/CodeToInject";
import { playInjectionFlow, type FrameMachine } from "@common/headless/frameRunner";
import { decodeIoLog } from "@common/ioLog/ioLog";
import { isScPlacementProblem, placeScCode } from "@common/southernCross/codePlacement";
import { isIntelHexProblem, readIntelHex, type IntelHexImage } from "@common/utils/intelHex";
import { createScSession, type ScTestSession } from "../harness/southernCross";

/*
 * The board's own demos (`Code/*.HEX` in the upstream repository, `fixtures/demos/README.md`), loaded through
 * the Intel HEX import and started as File › Open starts them (`src/main/open-file.ts`): Run's placement rules
 * and the monitor's GO (`dev/plans/SOUTHERN_CROSS_PLAN.md` §8, `demos.test.ts`).
 */

function readDemo(name: string): IntelHexImage {
  const image = readIntelHex(fs.readFileSync(path.join(__dirname, "fixtures/demos", name), "latin1"));
  if (isIntelHexProblem(image)) throw new Error(`${name}: ${image.problem} at line ${image.line}`);
  return image;
}

async function runDemo(name: string): Promise<ScTestSession> {
  const image = readDemo(name);
  const placement = placeScCode(
    image.segments.map((seg) => ({ startAddress: seg.address, emittedCode: seg.data })),
    image.start
  );
  if (isScPlacementProblem(placement)) throw new Error(`${name}: ${placement.code}`);
  const code: CodeToInject = {
    model: "scross",
    entryAddress: placement.entry,
    segments: placement.segments.map((seg) => ({
      startAddress: seg.startAddress,
      bankOffset: 0,
      emittedCode: Array.from(seg.emittedCode)
    })),
    options: {}
  };
  const s = await createScSession();
  playInjectionFlow(s.machine as unknown as FrameMachine, await s.machine.getCodeInjectionFlow("scross"), { code });
  return s;
}

/** The (segments, scan) pairs the program writes over `frames` frames: each 85h write with the 84h before it */
function scanPairs(s: ScTestSession, frames: number): Array<[number, number]> {
  s.machine.setIoLogRecording(true);
  s.runFrames(frames);
  let segments = -1;
  const pairs: Array<[number, number]> = [];
  for (const r of decodeIoLog(s.machine.getIoLog())) {
    if (r.read) continue;
    if ((r.port & 0xc7) === 0x84) segments = r.value;
    if ((r.port & 0xc7) === 0x85 && r.value & 0x3f) pairs.push([segments, r.value & 0x3f]);
  }
  return pairs;
}

describe("Southern Cross demos through the Intel HEX import", () => {
  it("reads MULTI.HEX's three programs and stops at the end-of-file record, before the CP/M padding", () => {
    const image = readDemo("MULTI.HEX");
    expect(image.segments.map((seg) => [seg.address, seg.data.length])).toEqual([
      [0x2100, 0x4f],
      [0x2200, 0x4d],
      [0x2300, 0x17]
    ]);
    expect(image.start).toBeUndefined();
  });

  it("MULTI: the first program counts 1 to 6 across the digits, leftmost first", async () => {
    const s = await runDemo("MULTI.HEX");
    const pairs = scanPairs(s, 20);
    const digits = [0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d];
    const scans = [0x20, 0x10, 0x08, 0x04, 0x02, 0x01];
    const expected = digits.map((d, i) => [d, scans[i]]);
    expect(pairs.length).toBeGreaterThanOrEqual(6);
    const first = pairs.findIndex(([d, sc]) => d === 0x06 && sc === 0x20);
    expect(first).toBeGreaterThanOrEqual(0);
    expect(pairs.slice(first, first + 6)).toEqual(expected);
  });

  it("MOVE3: lights segment g on the middle digit, then waits for a key", async () => {
    const s = await runDemo("MOVE3.HEX");
    s.runFrames(10);
    expect(s.segmentLatch).toBe(0x40);
    expect(s.scanLatch & 0x3f).toBe(0x04);
    expect(s.peek(0x2100)).toBe(0x04);
  });

  it("3DIGIT: shows 000 on the three right-hand digits", async () => {
    const s = await runDemo("3DIGIT.HEX");
    const pairs = scanPairs(s, 10);
    const seen = new Set(pairs.map(([d, sc]) => `${d}:${sc}`));
    for (const scan of [0x04, 0x02, 0x01]) expect(seen.has(`${0x3f}:${scan}`)).toBe(true);
  });
});
