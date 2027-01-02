import fs from "fs";
import path from "path";
import { Transform } from "stream";
import { pipeline } from "stream/promises";

import type { NextDistroProgress } from "@common/zxnext/nextDistribution";
import { NEXT_ROM_SETS, type NextRomSetId } from "@common/zxnext/romSets";
import { nextProfileOf, romSetOf } from "@emu/machines/zxNext/nextProfiles";
import { getKliveHomeBase } from "@main/portable";
import { KLIVE_HOME_FOLDER } from "@main/settings";
import { distributionImage } from "./nextDistributions";

/*
 * The SD cards the Next models run from. A model's *working copy* (`~/Klive/<sdWorkingCopy>`) is a copy of
 * its ROM set's base image, made when the model first runs or when the user resets it; the base image itself
 * is never written to (`dev/plans/NEXT_DISTRIBUTION_PLAN.md`, D6).
 */

export const kliveHomeFolder = (): string => path.join(getKliveHomeBase(), KLIVE_HOME_FOLDER);

/** The ROM set of a model */
export const romSetIdOf = (modelId: string | undefined): NextRomSetId => romSetOf(nextProfileOf(modelId)).id;

/** A model's working copy: `<Klive home>/<sdWorkingCopy>` */
export function workingCopyPath(modelId: string | undefined): string {
  return path.join(kliveHomeFolder(), nextProfileOf(modelId).sdWorkingCopy);
}

/**
 * Makes a model's working copy of its set's base image. It is written as `<card>.partial` and renamed when
 * complete, so a copy cut short never passes for a card, and an existing card is replaced only then.
 */
export async function makeWorkingCopy(
  modelId: string | undefined,
  options: { onProgress?: (progress: NextDistroProgress) => void; signal?: AbortSignal } = {}
): Promise<void> {
  const image = distributionImage(romSetIdOf(modelId));
  const target = workingCopyPath(modelId);
  const partial = `${target}.partial`;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const total = fs.statSync(image).size;
  let done = 0;
  const count = new Transform({
    transform(chunk: Buffer, _encoding, next) {
      done += chunk.length;
      options.onProgress?.({ step: "card", done, total });
      next(null, chunk);
    }
  });
  try {
    // --- A new file, not a file copy: that would take over the image's read-only mode
    fs.rmSync(partial, { force: true });
    await pipeline(fs.createReadStream(image, { highWaterMark: 1 << 20 }), count, fs.createWriteStream(partial), {
      signal: options.signal
    });
    fs.renameSync(partial, target);
  } catch (err) {
    fs.rmSync(partial, { force: true });
    throw err;
  }
}

/** The SD cards Klive up to 0.73 downloaded from kliveide.net (`<Klive home>/next-sd`); nothing uses them now */
export function oldCardDownloads(): { files: string[]; bytes: number } {
  const files = (Object.keys(NEXT_ROM_SETS) as NextRomSetId[])
    .map((setId) => path.join(kliveHomeFolder(), "next-sd", `${setId}.cim.gz`))
    .filter((file) => isFile(file));
  return { files, bytes: files.reduce((sum, file) => sum + fs.statSync(file).size, 0) };
}

/** Deletes them, and their folder when nothing else is in it */
export function deleteOldCardDownloads(): void {
  const { files } = oldCardDownloads();
  for (const file of files) fs.rmSync(file, { force: true });
  try {
    fs.rmdirSync(path.join(kliveHomeFolder(), "next-sd"));
  } catch {
    // --- Something of the user's is in it, or it is gone
  }
}

export function isFile(file: string): boolean {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}
