import { chmodSync, constants, copyFileSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";

import { NEXT_ROM_SETS, type NextRomSetId } from "@common/zxnext/romSets";

import { REPO_ROOT } from "./repoRoot";

/*
 * The ZX Spectrum Next's SD base images for a test, by ROM set: the one place the tests find them. They are the
 * distributions Klive downloads to the user's computer, and never in git: `npm run next-distro:fetch`
 * makes and checks them in the git-ignored `.local/next-distro/` (`KLIVE_NEXT_DISTRO_LOCAL` names
 * another folder).
 */

const LOCAL = process.env.KLIVE_NEXT_DISTRO_LOCAL || join(REPO_ROOT, ".local/next-distro");

/** The absolute path of a set's read-only base image; throws, naming the command, when it is not here */
export function nextSdBaseImage(setId: NextRomSetId): string {
  const file = join(LOCAL, `${setId}.cim`);
  if (!existsSync(file) || statSync(file).size !== NEXT_ROM_SETS[setId].distribution.imageSize) {
    throw new Error(`The ${setId} distribution is not here (${file}): run npm run next-distro:fetch`);
  }
  return file;
}

/** Makes an SD card of an image: a copy (a clone where the file system can) that can be written to */
export function copySdCard(source: string, target: string): void {
  copyFileSync(source, target, constants.COPYFILE_FICLONE);
  chmodSync(target, 0o644);
}
