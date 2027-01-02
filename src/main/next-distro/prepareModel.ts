import fs from "fs";
import path from "path";

import type { NextDistroProgress } from "@common/zxnext/nextDistribution";
import { NEXT_ROM_SETS } from "@common/zxnext/romSets";
import { NextDistroError, toDistroError } from "./distroError";
import { recordDistribution } from "./nextDistributions";
import { freeBytesOf, obtainDistribution, type ObtainOptions } from "./obtainDistribution";
import { imageName } from "./distributionRoms";
import { isFile, kliveHomeFolder, makeWorkingCopy, romSetIdOf, workingCopyPath } from "./workingCards";

export type PrepareOptions = Omit<ObtainOptions, "onProgress" | "signal"> & {
  onProgress: (progress: NextDistroProgress) => void;
  signal: AbortSignal;
};

/**
 * All the download dialog starts: gets the distribution a Next model needs, remembers where it is, and
 * makes the model's SD card unless it has one. When only the card fails, the distribution stays, so
 * trying again is quick.
 */
export async function prepareNextModel(modelId: string, options: PrepareOptions): Promise<void> {
  const setId = romSetIdOf(modelId);
  const needsCard = !isFile(workingCopyPath(modelId));
  if (needsCard) await ensureRoomForCard(modelId, options);
  await obtainDistribution(setId, options);
  recordDistribution(setId, options.folder);
  if (!needsCard) return;
  try {
    await makeWorkingCopy(modelId, options);
  } catch (err) {
    throw toDistroError(err, "failed");
  }
}

/** Before a long download: the card's own room, and the image's too when both are on one disk */
async function ensureRoomForCard(modelId: string, { folder, freeBytes = freeBytesOf }: PrepareOptions): Promise<void> {
  const setId = romSetIdOf(modelId);
  const { imageSize } = NEXT_ROM_SETS[setId].distribution;
  const home = kliveHomeFolder();
  const imageToo = !isFile(path.join(folder, imageName(setId))) && deviceOf(home) === deviceOf(folder);
  // --- The archive is gone by then, and is smaller than the card
  const needed = imageSize * (imageToo ? 2 : 1);
  const free = await freeBytes(existing(home));
  if (free < needed) throw new NextDistroError("noSpace", `${home} has ${free} bytes free; ${needed} are needed.`, needed);
}

/** The folder itself, or its nearest parent that exists */
function existing(folder: string): string {
  const parent = path.dirname(folder);
  return fs.existsSync(folder) || parent === folder ? folder : existing(parent);
}

function deviceOf(folder: string): number | undefined {
  try {
    return fs.statSync(existing(path.resolve(folder))).dev;
  } catch {
    return undefined;
  }
}
