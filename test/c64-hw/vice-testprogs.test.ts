import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/* An entry's time limit: the longest programs (spritegap2/3) take about 31 s since drive 8 runs with the C64 (step 6c) */
const ENTRY_TIMEOUT = 120_000;
/* The 1541's CPU suite (`drive/1541-testsuite`) runs about 4.5 minutes per disk */
const timeoutFor = (folder: string) => (folder === "drive/" ? 600_000 : ENTRY_TIMEOUT);

import { knownListName, knownResult, readTestList, runTestprog, testprogId, VICE_TESTPROGS } from "../harness/c64/viceTestprogs";

/*
 * VICE's testbench programs on the C64 core (`dev/plans/commodore/COMMODORE_PLAN.md` Phase 4d, D16): every
 * entry of the pass lists (`src/emu/machines/commodore/c64/wasm/{vicii,cia}-testprogs-pass.txt`) must still pass,
 * so the list only grows (an `expect:error` entry is listed when it fails as the test list expects: "xfail").
 * Every entry of the known-failures lists (`<vicii|cia>-testprogs-known.txt`) must give exactly its pinned result,
 * so a failing picture that moves, either way, or a failure that starts passing, is reviewed: the list is
 * rewritten with `PIN=1` on the runner below, and a new pass moves to the pass list. Slow tier; the material is fetched by `npm run cbm-tests:fetch -- vice` into the
 * git-ignored `.local/commodore/vice-testprogs/`, and the test is skipped without it. The whole suite with a
 * report: `npx tsx --tsconfig build/tsconfig.node.json test/harness/c64/runViceTestprogs.ts`.
 */

const LISTS = {
  "VICII/": "vicii-testprogs-pass.txt",
  "CIA/": "cia-testprogs-pass.txt",
  // --- The SID's digital part (Phase 5): sid-old the 6581, sid-new the 8580
  "SID/": "sid-testprogs-pass.txt",
  // --- Lorenz's CPU and CIA suite (Phase 5's proof; it needs the KERNAL, which the driver boots)
  "general/Lorenz-2.15/": "lorenz-testprogs-pass.txt",
  // --- The 1541 and its VIAs with the real DOS (DRIVE_1541.md Phase 6, step 6g)
  "drive/": "drive-testprogs-pass.txt"
};
const present = existsSync(join(VICE_TESTPROGS, "testbench/x64sc-testlist.txt"));

const CORE = join(__dirname, "../../src/emu/machines/commodore/c64/wasm");

/** A list's entries (`#` lines are comments); a known-failures line is `<id>\t<result>` */
function readList(file: string): string[] {
  return existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(line => line && !line.startsWith("#")) : [];
}

for (const [folder, list] of Object.entries(LISTS)) {
  describe.skipIf(!present)(`VICE testprogs: the ${folder} pass list`, () => {
    const passing = readFileSync(join(__dirname, "../../src/emu/machines/commodore/c64/wasm", list), "utf8")
      .split("\n")
      .filter(line => line && !line.startsWith("#"));
    const entries = present ? readTestList(folder) : [];

    it("names only entries of the test list", () => {
      const ids = new Set(entries.map(testprogId));
      expect(passing.filter(id => !ids.has(id))).toEqual([]);
    });

    for (const id of passing) {
      it(id, async () => {
        const entry = entries.find(e => testprogId(e) === id)!;
        const result = await runTestprog(entry);
        const outcome = result.outcome === "xfail" ? "pass" : result.outcome;
        expect(`${outcome}${result.detail && outcome !== "pass" ? ` (${result.detail})` : ""}`).toBe("pass");
      }, timeoutFor(folder));
    }
  });

  describe.skipIf(!present)(`VICE testprogs: the ${folder} known failures`, () => {
    const known = new Map(readList(join(CORE, knownListName(folder))).map(line => line.split("\t") as [string, string]));
    const passing = new Set(readList(join(CORE, list)));
    const entries = present ? readTestList(folder) : [];

    it("names only entries of the test list, none of the pass list", () => {
      const ids = new Set(entries.map(testprogId));
      expect([...known.keys()].filter(id => !ids.has(id) || passing.has(id))).toEqual([]);
    });

    for (const [id, pinned] of known) {
      it(id, async () => {
        const entry = entries.find(e => testprogId(e) === id)!;
        const result = await runTestprog(entry);
        // --- A pass is progress: move the entry to the pass list (and re-pin the rest)
        expect(knownResult(result), result.outcome === "pass" ? "now passes: move it to the pass list" : "changed").toBe(pinned);
      }, timeoutFor(folder));
    }
  });
}
