import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";

import { BareM6502 } from "../harness/m6502/bare";
import { runHarteCase, type HarteCase } from "../harness/m6502/harte";

/*
 * The committed sample of Tom Harte's 6502 tests (MIT, `harte-sample/LICENSE`): 16 cases per opcode,
 * every bus cycle checked (`dev/plans/commodore/CPU_6502_CORE.md` §4, test 1). The fast tier's check of
 * all 256 opcodes; the full 2.56 million cases are `harte-full.test.ts`, archived (`npm run test:archive`).
 */

const cases: HarteCase[] = JSON.parse(
  gunzipSync(readFileSync(join(__dirname, "harte-sample/6502-v1-sample.json.gz"))).toString("utf8")
);

describe("Harte's 6502 tests, the committed sample", () => {
  it("has 16 cases for each of the 256 opcodes", () => {
    expect(cases.length).toBe(256 * 16);
  });

  it("every case passes", () => {
    const machine = new BareM6502("nmos");
    const failures: string[] = [];
    for (const test of cases) {
      const problems = runHarteCase(machine, test);
      if (problems.length && failures.length < 10) failures.push(`${test.name}: ${problems.slice(0, 4).join("; ")}`);
    }
    expect(failures).toEqual([]);
  });
});
