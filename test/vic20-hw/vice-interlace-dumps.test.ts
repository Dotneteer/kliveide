import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { VICE_TESTPROGS } from "../harness/c64/viceTestprogs";
import { DUMP_TESTS, runDumpTest } from "../harness/vic20/viceTestprogs";

/*
 * The 6560's fields, scanned cycle by cycle on a real machine, with and without interlace (VICE's
 * `VIC20/vic_interlace/interlace_2021-08-16`). A scan reads one cycle a field, so each runs for up to ten minutes of the
 * machine's time: archived (`npm run test:archive`). `vic-timing.test.ts` keeps what they show in the fast tier.
 */
describe.skipIf(!existsSync(join(VICE_TESTPROGS, "VIC20/vic_interlace")))("The 6560's fields on a real machine", () => {
  for (const test of DUMP_TESTS.filter(t => t.id.includes("interlace"))) {
    it(test.id, () => {
      expect(runDumpTest(test).map(({ part, differences, first }) => ({ part, differences, first }))).toEqual([
        { part: test.parts[0], differences: 0, first: undefined }
      ]);
    }, 300_000);
  }
});
