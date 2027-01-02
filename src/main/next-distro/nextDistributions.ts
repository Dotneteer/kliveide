import fs from "fs";
import path from "path";
import { createHash } from "crypto";

import type { NextDistroLocations } from "@common/zxnext/nextDistribution";
import { NEXT_ROM_SETS, type NextRomSetId } from "@common/zxnext/romSets";
import { SETTING_NEXT_DISTRO_LOCATIONS } from "@common/settings/setting-const";
import { getKliveHomeBase } from "@main/portable";
import { KLIVE_HOME_FOLDER } from "@main/settings";
import { getSettingValue, setSettingValue } from "@main/settings-utils";
import { withImage } from "./cimReader";
import { NextDistroError } from "./distroError";
import { imageName } from "./obtainDistribution";

/*
 * The one place that answers "where is the ZX Spectrum Next distribution" and reads ROMs out of it
 * (`dev/plans/NEXT_DISTRIBUTION_PLAN.md`, D4, D5). A set's base image is a read-only `.cim` in the default
 * folder or in one the user chose.
 */

const DEFAULT = "default";

/** `<Klive home>/next-distro` (in the portable data folder when Klive is portable) */
export function defaultDistroFolder(): string {
  return path.join(getKliveHomeBase(), KLIVE_HOME_FOLDER, "next-distro");
}

const locations = (): NextDistroLocations => getSettingValue(SETTING_NEXT_DISTRO_LOCATIONS) ?? {};
const toFolder = (stored: string | undefined) => (!stored || stored === DEFAULT ? defaultDistroFolder() : stored);

/** The folder to offer for the next download */
export function offeredDistroFolder(): string {
  return toFolder(locations().lastFolder);
}

/** Where a set's base image is, or would be by default */
export function distributionImage(setId: NextRomSetId): string {
  return path.join(toFolder(locations().sets?.[setId]), imageName(setId));
}

/** Remembers where a set's image was put, and offers that folder next time; the other sets stay where they are */
export function recordDistribution(setId: NextRomSetId, folder: string): void {
  const stored = path.resolve(folder) === path.resolve(defaultDistroFolder()) ? DEFAULT : path.resolve(folder);
  const current = locations();
  setSettingValue(SETTING_NEXT_DISTRO_LOCATIONS, { lastFolder: stored, sets: { ...current.sets, [setId]: stored } });
}

export type NextDistributionState = "ready" | "missing" | "damaged";

/** Whether a set can be used: its image is there, complete, and its ROMs are the release's */
export function distributionState(setId: NextRomSetId): NextDistributionState {
  try {
    romsOf(setId);
    return "ready";
  } catch (err) {
    return err instanceof NextDistroError && err.kind === "missing" ? "missing" : "damaged";
  }
}

/** A ROM of a set (`enNextZX.rom`); throws a `missing` or a `damaged` error */
export function readDistributionRom(setId: NextRomSetId, rom: string): Uint8Array {
  const bytes = romsOf(setId).get(rom);
  if (!bytes) throw new Error(`${rom} is not a ROM of ${setId}.`);
  // --- A copy: the kept ROMs must stay as they were checked
  return bytes.slice();
}

/** The ROMs already read, kept as long as the image is the same file */
const kept = new Map<NextRomSetId, { stamp: string; roms: Map<string, Uint8Array> }>();

function romsOf(setId: NextRomSetId): Map<string, Uint8Array> {
  const image = distributionImage(setId);
  let stats: fs.Stats | undefined;
  try {
    stats = fs.statSync(image);
  } catch {
    // --- Not there, or on a drive that is not connected
  }
  if (!stats?.isFile()) throw new NextDistroError("missing", `${image} does not exist.`);
  const stamp = `${image}|${stats.size}|${stats.mtimeMs}`;
  const known = kept.get(setId);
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
    kept.delete(setId);
    throw new NextDistroError("damaged", `${image}: ${err instanceof Error ? err.message : String(err)}`);
  }
  kept.set(setId, { stamp, roms });
  return roms;
}
