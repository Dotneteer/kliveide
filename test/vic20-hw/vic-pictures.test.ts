import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { VICE_TESTPROGS } from "../harness/c64/viceTestprogs";
import { klivePicture, PICTURE_CASES, pictureDifferences, readReference } from "../harness/vic20/vicPictures";

/*
 * The VIC's pictures against xvic 3.9's (`dev/plans/commodore/VIC20.md` step 9e, D-9.6), dot for dot: Klive's own
 * probes, which write registers at exact cycles, and VICE's `VIC20/vic6561/` programs (fetched by
 * `npm run cbm-tests:fetch -- vice`, skipped without them). `xvic-references/README.md` says what is compared.
 */

const fetched = existsSync(VICE_TESTPROGS);

describe("The VIC's pictures match xvic's", () => {
  for (const c of PICTURE_CASES) {
    it.skipIf(!c.probe && !fetched)(c.id, async () => {
      const reference = await readReference(c.id);
      expect(reference, "no reference recorded").toBeDefined();
      const { width, pixels } = klivePicture(c, reference)!;
      expect(pictureDifferences(c.chip, width, pixels, reference!)).toEqual({ count: 0, first: undefined });
    });
  }
});
