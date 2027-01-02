import { readFileSync } from "node:fs";
import { join } from "node:path";

import { NEXT_ROM_FILES, type NextRomSetId } from "@common/zxnext/romSets";
import { nextProfileOf } from "@emu/machines/zxNext/nextProfiles";
import { readImageRom, readPublicNextRom } from "@main/next-distro/distributionRoms";

import { REPO_ROOT } from "./repoRoot";
import { nextSdBaseImage } from "./sdCards";

/*
 * The ZX Spectrum Next's ROMs for a test, by ROM set (`dev/ai/zxnext-models.md`
 * D9.5): the one place the tests get them. They are not in the repository: they are read out of the set's
 * distribution image (`nextSdBaseImage`). Without a set, the implicit model's (`ks2-30201`).
 */

/** The bytes of a ROM of a set */
export function readNextRom(file: string, setId: NextRomSetId = nextProfileOf().romSet): Uint8Array {
  return readImageRom(nextSdBaseImage(setId), setId, file);
}

/**
 * A file of the app's public folder, by its path there, as the app's file provider reads it: a Next ROM
 * (`roms/zxnext/<setId>/<rom>`) out of its set's image, anything else from `src/public`
 */
export function readPublicFile(path: string): Uint8Array {
  return readPublicNextRom(path, nextSdBaseImage) ?? new Uint8Array(readFileSync(join(REPO_ROOT, "src/public", path)));
}

/** The four images the core needs, as `uploadWasmV2RomImages` takes them */
export function readNextRomImages(setId?: NextRomSetId) {
  return {
    nextRom: readNextRom(NEXT_ROM_FILES.nextRom, setId),
    divMmcRom: readNextRom(NEXT_ROM_FILES.divMmcRom, setId),
    multifaceRom: readNextRom(NEXT_ROM_FILES.multifaceRom, setId),
    altRom: readNextRom(NEXT_ROM_FILES.altRom, setId)
  };
}
