import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { VICE_TESTPROGS } from "../harness/c64/viceTestprogs";
import { DUMP_TESTS, readXvicList, runDumpTest, runXvicTestprog, VIC20_KNOWN_LIST, VIC20_PASS_LIST } from "../harness/vic20/viceTestprogs";

/*
 * VICE's testbench on the VIC-20 core (`dev/plans/commodore/VIC20.md` step 9e): every automatic entry of xvic's list
 * against the core's pass and known lists, and the scans of the raster, the bus and the light pen against the dumps
 * of real machines. The interlace scans run for minutes: `vice-interlace-dumps.test.ts`, archived. The material is
 * fetched by `npm run cbm-tests:fetch -- vice` and never committed; the test is skipped without it.
 */

const CORE = join(__dirname, "../../src/emu/machines/commodore/vic20/wasm");
const present = existsSync(join(VICE_TESTPROGS, "testbench/xvic-testlist.txt"));

const readList = (file: string) =>
  readFileSync(join(CORE, file), "utf8")
    .split("\n")
    .filter(line => line && !line.startsWith("#"));
const passing = readList(VIC20_PASS_LIST);
const known = new Map(readList(VIC20_KNOWN_LIST).map(line => line.split("\t") as [string, string]));

describe("The testprogs lists", () => {
  it("name each entry once", () => {
    const all = [...passing, ...known.keys()];
    expect(new Set(all).size).toBe(all.length);
  });
});

describe.skipIf(!present)("VICE testprogs on the VIC-20", () => {
  const entries = present ? readXvicList() : [];

  it("has a pinned result for every automatic entry", () => {
    expect(entries.length).toBe(passing.length + known.size);
  });

  for (const entry of entries) {
    it(`${entry.folder}/${entry.program} ${entry.options.join(" ")}`, () => {
      const { id, outcome, detail } = runXvicTestprog(entry);
      if (passing.includes(id)) expect(`${outcome} ${detail ?? ""}`.trim()).toBe("pass");
      else expect(`${outcome}: ${detail ?? ""}`).toBe(known.get(id));
    }, 60_000);
  }
});

describe.skipIf(!present)("The scans of real machines", () => {
  for (const test of DUMP_TESTS.filter(t => !t.id.includes("interlace"))) {
    it(test.id, () => {
      for (const { part, differences, first, otherBus } of runDumpTest(test)) {
        // --- Two of the four chips leave another byte on the idle bus (the core's README, "The idle bus")
        if (otherBus) expect(first, part).toMatch(/: 9[12] for 20$/);
        else expect({ part, differences, first }).toEqual({ part, differences: 0, first: undefined });
      }
    }, 60_000);
  }
});
