import fs from "fs";
import path from "path";
import { createHash } from "crypto";

import type { NextDistroLocations } from "@common/zxnext/nextDistribution";
import { NEXT_ROM_SETS, nextRomOfPath, type NextRomSetId } from "@common/zxnext/romSets";
import { withImage } from "./cimReader";
import { NextDistroError } from "./distroError";

/*
 * The ZX Spectrum Next's ROMs, read out of a set's base image (`dev/plans/NEXT_DISTRIBUTION_PLAN.md`, D5).
 *
 * It knows no settings and no Electron: the app (`nextDistributions.ts`), the unit-test worker, the
 * command line, the tests and the developer's tools each say where the images are.
 */

/** A base image's file name */
export const imageName = (setId: NextRomSetId): string => `${setId}.cim`;

/** What a location in the settings is when the user did not choose a folder */
export const DEFAULT_LOCATION = "default";

/** The default folder below a Klive home folder (`~/Klive`) */
export const defaultFolderIn = (kliveHome: string): string => path.join(kliveHome, "next-distro");

/** The folder a stored location means */
export function folderOfLocation(stored: string | undefined, defaultFolder: string): string {
  return !stored || stored === DEFAULT_LOCATION ? defaultFolder : stored;
}

/** Where a set's image is by the stored locations, or would be by default */
export function imageByLocations(
  setId: NextRomSetId,
  locations: NextDistroLocations | undefined,
  defaultFolder: string
): string {
  return path.join(folderOfLocation(locations?.sets?.[setId], defaultFolder), imageName(setId));
}

/** The ROMs already read, by image: kept as long as the image is the same file */
const kept = new Map<string, { stamp: string; roms: Map<string, Uint8Array> }>();

/**
 * Every ROM of a set, each checked against the manifest; the bytes are the kept ones, so do not change
 * them. Throws a `missing` or a `damaged` error
 */
export function romsOfImage(image: string, setId: NextRomSetId): ReadonlyMap<string, Uint8Array> {
  let stats: fs.Stats | undefined;
  try {
    stats = fs.statSync(image);
  } catch {
    // --- Not there, or on a drive that is not connected
  }
  if (!stats?.isFile()) {
    throw new NextDistroError(
      "missing",
      `The ZX Spectrum Next's system software (NextZXOS ${NEXT_ROM_SETS[setId].nextZxOs}) is not on this computer: ` +
        `${image} does not exist.`
    );
  }
  const stamp = `${setId}|${stats.size}|${stats.mtimeMs}`;
  const known = kept.get(image);
  if (known?.stamp === stamp) return known.roms;

  const { files, source } = NEXT_ROM_SETS[setId];
  const roms = new Map<string, Uint8Array>();
  try {
    withImage(image, (volume) => {
      for (const [name, info] of Object.entries(files)) {
        const bytes = volume.read(`${source.dir}/${name}`);
        if (createHash("sha256").update(bytes).digest("hex") !== info.sha256) {
          throw new Error(`${name} is not the release's.`);
        }
        roms.set(name, bytes);
      }
    });
  } catch (err) {
    kept.delete(image);
    throw new NextDistroError("damaged", `${image}: ${err instanceof Error ? err.message : String(err)}`);
  }
  kept.set(image, { stamp, roms });
  return roms;
}

/** A ROM of a set (`enNextZX.rom`), as a copy; throws a `missing` or a `damaged` error */
export function readImageRom(image: string, setId: NextRomSetId, rom: string): Uint8Array {
  const bytes = romsOfImage(image, setId).get(rom);
  if (!bytes) throw new Error(`${rom} is not a ROM of ${setId}.`);
  return bytes.slice();
}

/**
 * For a file provider: the bytes of a distribution ROM when `file`, relative to the public folder, names
 * one (`roms/zxnext/<setId>/<rom>`), or undefined for every other file
 */
export function readPublicNextRom(file: string, imageOf: (setId: NextRomSetId) => string): Uint8Array | undefined {
  const rom = nextRomOfPath(file);
  return rom && readImageRom(imageOf(rom.setId), rom.setId, rom.file);
}
