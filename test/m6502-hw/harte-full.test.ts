import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { BareM6502 } from "../harness/m6502/bare";
import { runHarteCase, type HarteCase } from "../harness/m6502/harte";

/*
 * Tom Harte's full 6502 set (`6502/v1`, MIT): 256 opcodes x 10,000 cases, every bus cycle checked
 * (`dev/plans/commodore/CPU_6502_CORE.md` §4, test 1). Slow tier; the files are fetched into the
 * git-ignored `.local/commodore/harte/` by `npm run cbm-tests:fetch -- harte`, and the test is skipped
 * without them. Phase 1's exit: 0 mismatches, with Harte's ANE/LXA constant $EE (the core's default).
 */

const DIR = join(__dirname, "../../.local/commodore/harte/6502/v1");
const present = existsSync(join(DIR, "ff.json"));

describe.skipIf(!present)("Harte's SingleStepTests 6502/v1, every case", () => {
  const machine = present ? new BareM6502("nmos") : undefined;
  for (let opcode = 0; opcode < 256; opcode++) {
    const name = opcode.toString(16).padStart(2, "0");
    it(`opcode $${name}`, () => {
      const cases: HarteCase[] = JSON.parse(readFileSync(join(DIR, `${name}.json`), "utf8"));
      const failures: string[] = [];
      for (const test of cases) {
        const problems = runHarteCase(machine!, test);
        if (problems.length && failures.length < 5) failures.push(`${test.name}: ${problems.slice(0, 4).join("; ")}`);
      }
      expect(failures).toEqual([]);
    });
  }
});
