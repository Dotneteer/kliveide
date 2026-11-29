import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { readTestList, runTestprog, testprogId, VICE_TESTPROGS } from "../harness/c64/viceTestprogs";

/*
 * VICE's testbench programs on the C64 core (`dev/plans/commodore/COMMODORE_PLAN.md` Phase 4d, D16): every
 * entry of the pass list (`src/emu/machines/commodore/c64/wasm/vicii-testprogs-pass.txt`) must still pass,
 * so the list only grows. Slow tier; the material is fetched by `npm run cbm-tests:fetch -- vice` into the
 * git-ignored `.local/commodore/vice-testprogs/`, and the test is skipped without it. The whole suite with a
 * report: `npx tsx --tsconfig build/tsconfig.node.json test/harness/c64/runViceTestprogs.ts`.
 */

const PASS_LIST = join(__dirname, "../../src/emu/machines/commodore/c64/wasm/vicii-testprogs-pass.txt");
const present = existsSync(join(VICE_TESTPROGS, "testbench/x64sc-testlist.txt"));

describe.skipIf(!present)("VICE testprogs: the VIC-II pass list", () => {
  const passing = readFileSync(PASS_LIST, "utf8")
    .split("\n")
    .filter(line => line && !line.startsWith("#"));
  const entries = present ? readTestList("VICII/") : [];

  it("names only entries of the test list", () => {
    const ids = new Set(entries.map(testprogId));
    expect(passing.filter(id => !ids.has(id))).toEqual([]);
  });

  for (const id of passing) {
    it(id, async () => {
      const entry = entries.find(e => testprogId(e) === id)!;
      const result = await runTestprog(entry);
      expect(`${result.outcome}${result.detail ? ` (${result.detail})` : ""}`).toBe("pass");
    });
  }
});
