import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import sharp from "sharp";

import { knownList, knownListName, PEPTO_PAL, readTestList, runTestprog, VICE_TESTPROGS, type TestprogResult } from "./viceTestprogs";

/*
 * Runs VICE's testbench programs on the C64 core (`viceTestprogs.ts`) and writes a report to
 * `.local/c64-testprogs/<prefix>.txt`:
 *
 *   npx tsx --tsconfig build/tsconfig.node.json test/harness/c64/runViceTestprogs.ts [prefix, default VICII/] [filter]
 *
 * Fetch the material first: `npm run cbm-tests:fetch -- vice`. With `DUMP=1`, each failing screenshot test
 * also gets a picture in `.local/c64-testprogs/img/`: ours, the reference and the differing pixels (red),
 * side by side, in the pepto palette. With `PIN=1` (and no filter), the entries that fail are written to the
 * core's known-failures list, `src/emu/machines/commodore/c64/wasm/<vicii|cia>-testprogs-known.txt`, which
 * `test/c64-hw/vice-testprogs.test.ts` pins: run it only after reviewing the change in each listed result.
 */

/** Ours | reference | difference, side by side, as a PNG */
async function writeComparison(file: string, pictures: NonNullable<TestprogResult["pictures"]>) {
  const { width, height, ours, reference } = pictures;
  const rgb = Buffer.alloc(width * 3 * height * 3);
  const put = (x: number, y: number, colour: number) => {
    const at = (y * width * 3 + x) * 3;
    rgb[at] = colour >> 16;
    rgb[at + 1] = (colour >> 8) & 0xff;
    rgb[at + 2] = colour & 0xff;
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      put(x, y, PEPTO_PAL[ours[i]]);
      put(width + x, y, PEPTO_PAL[reference[i]]);
      put(2 * width + x, y, ours[i] === reference[i] ? 0x202020 : 0xff0000);
    }
  }
  await sharp(rgb, { raw: { width: width * 3, height, channels: 3 } }).png().toFile(file);
}
async function main() {
  const [prefix = "VICII/", filter = ""] = process.argv.slice(2);
  const entries = readTestList(prefix).filter(e => `${e.folder}/${e.program}`.includes(filter));
  const results: TestprogResult[] = [];
  for (const entry of entries) {
    const started = Date.now();
    const result = await runTestprog(entry);
    results.push(result);
    const ms = Date.now() - started;
    console.log(`${result.outcome.padEnd(7)} ${result.id}${result.detail ? `  (${result.detail})` : ""}  ${ms} ms`);
    if (process.env.DUMP && result.outcome === "fail" && result.pictures) {
      const dir = join(VICE_TESTPROGS, "../../c64-testprogs/img");
      mkdirSync(dir, { recursive: true });
      await writeComparison(join(dir, `${result.id.replace(/[^\w.-]+/g, "_")}.png`), result.pictures);
    }
  }
  const count = (outcome: string) => results.filter(r => r.outcome === outcome).length;
  const summary = `${results.length} entries: ${count("pass")} pass, ${count("xfail")} xfail (an expected error), ${count("fail")} fail, ${count("timeout")} timeout, ${count("noref")} noref, ${count("skip")} skip`;
  console.log(summary);
  const out = join(VICE_TESTPROGS, "../../c64-testprogs");
  mkdirSync(out, { recursive: true });
  const file = join(out, `${prefix.replace(/\W+/g, "_")}${filter ? `-${filter.replace(/\W+/g, "_")}` : ""}.txt`);
  writeFileSync(file, [summary, ...results.map(r => `${r.outcome}\t${r.id}\t${r.detail ?? ""}`)].join("\n") + "\n");
  console.log(`Report: ${file}`);
  if (process.env.PIN && !filter) {
    const known = join(__dirname, "../../../src/emu/machines/commodore/c64/wasm", knownListName(prefix));
    writeFileSync(known, knownList(results));
    console.log(`Known failures pinned: ${known}`);
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
