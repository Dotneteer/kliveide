import fs from "fs";
import path from "path";

import type { NextDistroLocations } from "@common/zxnext/nextDistribution";
import { NEXT_ROM_SETS, type NextRomSetId } from "@common/zxnext/romSets";
import { SETTING_NEXT_DISTRO_LOCATIONS } from "@common/settings/setting-const";
import { getKliveHomeBase } from "@main/portable";
import { KLIVE_HOME_FOLDER } from "@main/settings";
import { getSettingValue, setSettingValue } from "@main/settings-utils";
import {
  DEFAULT_LOCATION,
  defaultFolderIn,
  folderOfLocation,
  imageByLocations,
  imageName,
  readImageRom,
  romsOfImage
} from "./distributionRoms";
import { NextDistroError } from "./distroError";

/*
 * The one place that answers "where is the ZX Spectrum Next distribution" and reads ROMs out of it
 * (`dev/plans/NEXT_DISTRIBUTION_PLAN.md`, D4, D5). A set's base image is a read-only `.cim` in the default
 * folder or in one the user chose.
 */

/** `<Klive home>/next-distro` (in the portable data folder when Klive is portable) */
export function defaultDistroFolder(): string {
  return defaultFolderIn(path.join(getKliveHomeBase(), KLIVE_HOME_FOLDER));
}

const locations = (): NextDistroLocations => getSettingValue(SETTING_NEXT_DISTRO_LOCATIONS) ?? {};

/** The folder to offer for the next download */
export function offeredDistroFolder(): string {
  return folderOfLocation(locations().lastFolder, defaultDistroFolder());
}

/**
 * Where a set's base image is, or would be by default. A development run without the user's own image
 * takes the one `npm run next-distro:fetch` made (`KLIVE_NEXT_DISTRO_DEV`, set by `src/main/index.ts`)
 */
export function distributionImage(setId: NextRomSetId): string {
  const image = imageByLocations(setId, locations(), defaultDistroFolder());
  const devFolder = process.env.KLIVE_NEXT_DISTRO_DEV;
  if (!devFolder || fs.existsSync(image)) return image;
  const devImage = path.join(devFolder, imageName(setId));
  return fs.existsSync(devImage) ? devImage : image;
}

/** Every set's image, for a worker that cannot read the settings */
export function distributionImages(): Record<NextRomSetId, string> {
  const ids = Object.keys(NEXT_ROM_SETS) as NextRomSetId[];
  return Object.fromEntries(ids.map((id) => [id, distributionImage(id)])) as Record<NextRomSetId, string>;
}

/** Remembers where a set's image was put, and offers that folder next time; the other sets stay where they are */
export function recordDistribution(setId: NextRomSetId, folder: string): void {
  const stored = path.resolve(folder) === path.resolve(defaultDistroFolder()) ? DEFAULT_LOCATION : path.resolve(folder);
  const current = locations();
  setSettingValue(SETTING_NEXT_DISTRO_LOCATIONS, { lastFolder: stored, sets: { ...current.sets, [setId]: stored } });
}

export type NextDistributionState = "ready" | "missing" | "damaged";

/** Whether a set can be used: its image is there, complete, and its ROMs are the release's */
export function distributionState(setId: NextRomSetId): NextDistributionState {
  try {
    romsOfImage(distributionImage(setId), setId);
    return "ready";
  } catch (err) {
    return err instanceof NextDistroError && err.kind === "missing" ? "missing" : "damaged";
  }
}

/** A ROM of a set (`enNextZX.rom`); throws a `missing` or a `damaged` error */
export function readDistributionRom(setId: NextRomSetId, rom: string): Uint8Array {
  return readImageRom(distributionImage(setId), setId, rom);
}

/** The images on this computer that are the user's, with their sizes; a development run's own are not listed */
export function userDistributions(): { setId: NextRomSetId; file: string; bytes: number }[] {
  return (Object.keys(NEXT_ROM_SETS) as NextRomSetId[])
    .map((setId) => ({ setId, file: imageByLocations(setId, locations(), defaultDistroFolder()) }))
    .filter(({ file }) => fs.existsSync(file))
    .map((image) => ({ ...image, bytes: fs.statSync(image.file).size }));
}
