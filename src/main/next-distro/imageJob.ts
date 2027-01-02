import fs from "fs";

import { FatFileSystem } from "@common/diskfs/fat";
import type { NextDistroProgress } from "@common/zxnext/nextDistribution";
import { NEXT_ROM_SETS, type NextRomSetId } from "@common/zxnext/romSets";
import { readTarGzFiles, readZipFiles, type ArchiveFile } from "@main/tool-install/archive";
import { CardImageBuilder } from "./cardImage";
import { CimReader } from "./cimReader";
import { ContentDigest, checkContents, volumeFiles } from "./distroContents";
import { NextDistroError, cancelledError, toDistroError } from "./distroError";

/*
 * The heavy part of getting a distribution: making the `.cim` image of an archive, and checking an
 * image. It runs in a worker (`distroWorker.ts`), so it imports nothing of Electron and no settings.
 */

export type ImageJob =
  /** Makes `image` of `archive` and checks it */
  | { kind: "build"; setId: NextRomSetId; archive: string; image: string }
  /** Checks that `image` holds exactly the set's release */
  | { kind: "check"; setId: NextRomSetId; image: string };

export type ImageJobOptions = {
  onProgress?: (progress: NextDistroProgress) => void;
  signal?: AbortSignal;
};

export async function runImageJob(job: ImageJob, options: ImageJobOptions = {}): Promise<void> {
  try {
    if (job.kind === "build") await buildImage(job.setId, job.archive, job.image, options);
    await checkImage(job.setId, job.image, options);
  } catch (err) {
    throw options.signal?.aborted ? cancelledError() : toDistroError(err, "wrongContents");
  }
}

async function buildImage(setId: NextRomSetId, archive: string, image: string, options: ImageJobOptions): Promise<void> {
  const { distribution, source } = NEXT_ROM_SETS[setId];
  const builder = new CardImageBuilder(image, source.ref.toUpperCase(), cardDate(distribution.date));
  const digest = new ContentDigest();
  for await (const { path, data } of archiveFiles(archive, options.signal)) {
    await breathe(options.signal);
    // --- A file too many or too big is not the release, and must not fill the memory first
    if (digest.fileCount >= distribution.fileCount || digest.unpackedSize + data.length > distribution.unpackedSize) {
      throw new NextDistroError("wrongContents", `${archive} has more files than ${setId} (at ${path}).`);
    }
    digest.add(path, data);
    builder.addFile(path, data);
    options.onProgress?.({ step: "image", done: digest.fileCount, total: distribution.fileCount });
  }
  // --- Here too, so a wrong archive is not written out first
  checkContents(setId, digest.facts());
  await builder.save(options.signal);
}

async function checkImage(setId: NextRomSetId, image: string, options: ImageJobOptions): Promise<void> {
  const total = NEXT_ROM_SETS[setId].distribution.fileCount;
  const digest = new ContentDigest();
  const reader = new CimReader(image);
  try {
    for (const { path, data } of volumeFiles(FatFileSystem.open(reader))) {
      await breathe(options.signal);
      digest.add(path, data);
      options.onProgress?.({ step: "check", done: Math.min(digest.fileCount, total), total });
    }
  } finally {
    reader.close();
  }
  checkContents(setId, digest.facts());
}

/**
 * The files of a downloaded archive, without the top folder every GitLab archive puts them in
 * (`tbblue-<commit>/`)
 */
export async function* archiveFiles(archive: string, signal?: AbortSignal): AsyncGenerator<ArchiveFile> {
  let top: string | undefined;
  for await (const { path, data } of openArchive(archive, signal)) {
    const parts = path.split("/");
    top ??= parts[0];
    if (parts.length < 2 || parts[0] !== top || parts.includes("..")) {
      throw new NextDistroError("wrongContents", `${archive} is not an archive of the distribution (${path}).`);
    }
    yield { path: parts.slice(1).join("/"), data };
  }
}

function openArchive(archive: string, signal?: AbortSignal): AsyncIterable<ArchiveFile> | Iterable<ArchiveFile> {
  switch (fileKind(archive)) {
    case "gzip":
      return readTarGzFiles(archive, signal);
    case "zip":
      return readZipFiles(archive);
    default:
      throw new NextDistroError("unreadable", `${archive} is not a .tar.gz or a .zip file.`);
  }
}

/** What a file is, by its first bytes */
export function fileKind(file: string): "gzip" | "zip" | "cim" | undefined {
  const head = Buffer.alloc(4);
  const fd = fs.openSync(file, "r");
  try {
    fs.readSync(fd, head, 0, 4, 0);
  } finally {
    fs.closeSync(fd);
  }
  if (head[0] === 0x1f && head[1] === 0x8b) return "gzip";
  const text = head.toString("latin1");
  return text === "PK\x03\x04" ? "zip" : text === "CIMF" ? "cim" : undefined;
}

/** FAT dates are local time: the UTC date's own fields, so the image does not depend on the time zone */
export function cardDate(utc: string): Date {
  const d = new Date(utc);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds());
}

/** Lets a cancel in, and throws when there was one */
async function breathe(signal: AbortSignal | undefined): Promise<void> {
  if (!signal) return;
  await new Promise((resolve) => setImmediate(resolve));
  if (signal.aborted) throw cancelledError();
}
