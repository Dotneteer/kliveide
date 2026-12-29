import fs from "fs";
import os from "os";
import path from "path";
import zlib from "zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createSession } from "../harness/zxnext";
import { framePng } from "../harness/zxnext/core/capture";
import { rowRuns } from "../harness/zxnext/core/frame";
import { FIXTURES } from "./lz80ncReplay";

/* The .nex an LZ80N build hands to Run starts and keeps running on the Next core. */
let temp: string;
beforeAll(() => (temp = fs.mkdtempSync(path.join(os.tmpdir(), "klive-lz80n-run-"))));
afterAll(() => fs.rmSync(temp, { recursive: true, force: true }));

describe("an LZ80N program on the ZX Spectrum Next", () => {
  it("prints its five lines and stays in its main loop", async () => {
    const nex = path.join(temp, "hello.nex");
    fs.writeFileSync(nex, zlib.gunzipSync(fs.readFileSync(path.join(FIXTURES, "hello.nex.gz"))));
    const s = await createSession();
    await s.loadProgramFile(nex);
    s.runFrames(20);
    const printed = s.screen();
    if (process.env.LZ80N_SHOT) fs.writeFileSync(process.env.LZ80N_SHOT, await framePng(printed));

    // --- A row that crosses characters has many colour runs; the border and empty paper have at most three
    const inked = Array.from({ length: printed.height }, (_, y) => rowRuns(printed, y).length > 3).filter(Boolean);
    expect(inked.length).toBeGreaterThan(5 * 5);

    s.runFrames(50);
    expect(Buffer.from(s.screen().rgba).equals(Buffer.from(printed.rgba))).toBe(true);
  });
});
