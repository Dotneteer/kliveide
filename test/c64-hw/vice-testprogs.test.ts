import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { readTestList, runTestprog, testprogId, VICE_TESTPROGS } from "../harness/c64/viceTestprogs";

/*
 * VICE's testbench programs on the C64 core (`dev/plans/commodore/COMMODORE_PLAN.md` Phase 4d, D16): every
 * entry of the pass lists (`src/emu/machines/commodore/c64/wasm/{vicii,cia}-testprogs-pass.txt`) must still pass,
 * so the list only grows (an `expect:error` entry is listed when it fails as the test list expects: "xfail"). Slow tier; the material is fetched by `npm run cbm-tests:fetch -- vice` into the
 * git-ignored `.local/commodore/vice-testprogs/`, and the test is skipped without it. The whole suite with a
 * report: `npx tsx --tsconfig build/tsconfig.node.json test/harness/c64/runViceTestprogs.ts`.
 */

const LISTS = { "VICII/": "vicii-testprogs-pass.txt", "CIA/": "cia-testprogs-pass.txt" };
const present = existsSync(join(VICE_TESTPROGS, "testbench/x64sc-testlist.txt"));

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
      });
    }
  });
}
