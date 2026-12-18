import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { readTestList, runTestprog, testprogId, VICE_TESTPROGS } from "../harness/c64/viceTestprogs";

/*
 * A sample of VICE's testbench programs on the C64 core, for the slow tier's 8-minute budget
 * (`dev/plans/SLOW_TESTS_SMOKE_SET_PLAN.md`): the entries of
 * `src/emu/machines/commodore/c64/wasm/smoke-testprogs.txt`, a few from each pass list, chosen by their
 * measured time so that this file stays under 150 s. The full lists run in `vice-testprogs.test.ts`, which
 * is archived (`npm run test:archive`).
 *
 * Every smoke entry must be in its folder's pass list, so the sample never holds an entry the full run
 * does not also hold. The material is fetched by `npm run cbm-tests:fetch -- vice` into the git-ignored
 * `.local/commodore/vice-testprogs/`, and the test is skipped without it.
 */

/** The pass list of each testbench folder, as `vice-testprogs.test.ts` names them */
const PASS_LISTS: Record<string, string> = {
  "VICII/": "vicii-testprogs-pass.txt",
  "CIA/": "cia-testprogs-pass.txt",
  "SID/": "sid-testprogs-pass.txt",
  "general/Lorenz-2.15/": "lorenz-testprogs-pass.txt",
  "drive/": "drive-testprogs-pass.txt"
};
/* The longest entry in the sample takes a few seconds; the limit is for a regression that hangs */
const ENTRY_TIMEOUT = 60_000;

const CORE = join(__dirname, "../../src/emu/machines/commodore/c64/wasm");
const present = existsSync(join(VICE_TESTPROGS, "testbench/x64sc-testlist.txt"));

/** A list's entries (`#` lines are comments) */
function readList(file: string): string[] {
  return readFileSync(join(CORE, file), "utf8")
    .split("\n")
    .filter((line) => line && !line.startsWith("#"));
}

const smoke = readList("smoke-testprogs.txt");
const folderOf = (id: string) => Object.keys(PASS_LISTS).find((folder) => id.startsWith(folder));

describe("VICE testprogs: the smoke sample's list", () => {
  it("names each entry once, each in its folder's pass list", () => {
    expect(new Set(smoke).size).toBe(smoke.length);
    const outside = smoke.filter((id) => {
      const folder = folderOf(id);
      return !folder || !readList(PASS_LISTS[folder]).includes(id);
    });
    expect(outside).toEqual([]);
  });
});

describe.skipIf(!present)("VICE testprogs: the smoke sample", () => {
  const entries = present ? Object.keys(PASS_LISTS).flatMap((folder) => readTestList(folder)) : [];

  for (const id of smoke) {
    it(id, async () => {
      const entry = entries.find((e) => testprogId(e) === id);
      expect(entry, "not in the test list").toBeDefined();
      const result = await runTestprog(entry!);
      const outcome = result.outcome === "xfail" ? "pass" : result.outcome;
      expect(`${outcome}${result.detail && outcome !== "pass" ? ` (${result.detail})` : ""}`).toBe("pass");
    }, ENTRY_TIMEOUT);
  }
});
