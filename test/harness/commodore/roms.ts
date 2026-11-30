import { readFileSync } from "node:fs";
import { join } from "node:path";

import { cbmRomPath, type CbmRomId } from "@common/commodore/cbmRoms";

/*
 * The Commodore ROM files for a test (`dev/plans/commodore/COMMODORE_PLAN.md` §0.2): the one place the
 * tests find them, as `nextRomFile()` is for the Next.
 */

const REPO_ROOT = join(__dirname, "../../..");

/** The absolute path of a shipped Commodore ROM */
export function cbmRomFile(id: CbmRomId): string {
  return join(REPO_ROOT, "src/public", cbmRomPath(id));
}

/** The bytes of a shipped Commodore ROM */
export function readCbmRom(id: CbmRomId): Uint8Array {
  return new Uint8Array(readFileSync(cbmRomFile(id)));
}
