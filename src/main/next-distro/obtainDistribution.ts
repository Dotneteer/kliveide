import fs from "fs";
import path from "path";

import type { NextDistroProgress } from "@common/zxnext/nextDistribution";
import { NEXT_ROM_SETS, type NextRomSetId } from "@common/zxnext/romSets";
import {
  DownloadHttpError,
  DownloadTooLargeError,
  downloadToFile,
  isDownloadCancelled
} from "@main/tool-install/download";
import { imageName } from "./distributionRoms";
import { NextDistroError, cancelledError, toDistroError } from "./distroError";
import { plainFetch } from "./plainFetch";
import { fileKind, type ImageJob, type ImageJobOptions } from "./imageJob";

/*
 * Gets a ZX Spectrum Next distribution onto the user's computer as a `.cim` base image
 * (`dev/plans/NEXT_DISTRIBUTION_PLAN.md`, D1-D4, D9).
 *
 * The complete release is downloaded from SpecNext's own GitLab, at the set's pinned commit, and every
 * file of it goes on the image unchanged. Everything is written under a `.partial` name: the image gets
 * its own name only after it was read back and its files were the release's.
 *
 * It knows no settings and no default folder, so the developer's `next-distro:fetch` runs the same code.
 */

/** The one place the distribution is downloaded from */
export const NEXT_DISTRO_HOST = "https://gitlab.com/";

/** The Next License, which System/Next and NextZXOS come under */
export const NEXT_LICENSE_URL = `${NEXT_DISTRO_HOST}thesmog358/tbblue/-/blob/master/LICENSE.md`;

/** The download host: the fixed one, or `KLIVE_NEXT_DISTRO_BASE_URL` in a Klive that is not packaged */
export function nextDistroHost(isPackaged: boolean, env: NodeJS.ProcessEnv = process.env): string {
  const url = (!isPackaged && env.KLIVE_NEXT_DISTRO_BASE_URL) || NEXT_DISTRO_HOST;
  return url.endsWith("/") ? url : `${url}/`;
}

/** The archive of a set's release */
export function nextDistroUrl(setId: NextRomSetId, host = NEXT_DISTRO_HOST): string {
  return sourceArchiveUrl(NEXT_ROM_SETS[setId].source, host);
}

/** The archive of a commit of SpecNext's distribution */
export function sourceArchiveUrl({ project, commit }: { project: string; commit: string }, host = NEXT_DISTRO_HOST): string {
  return `${host}${project}/-/archive/${commit}/${project.split("/").pop()}-${commit}.tar.gz`;
}

export type ObtainOptions = {
  /** The folder the image goes to; made when it is missing */
  folder: string;
  userAgent: string;
  /** Makes and checks images: `runImageJobInWorker` in the app */
  runJob: (job: ImageJob, options: ImageJobOptions) => Promise<void>;
  /** A file the user has, used in place of the download: GitLab's archive or an image Klive made */
  file?: string;
  host?: string;
  onProgress?: (progress: NextDistroProgress) => void;
  signal?: AbortSignal;
  /** The app's own folder, where the image must not go: an update would delete it */
  appFolder?: string;
  /** The free bytes in a folder; the file system's answer when omitted */
  freeBytes?: (folder: string) => Promise<number>;
};

/**
 * Makes sure `<folder>/<setId>.cim` is the set's base image and returns its path. An image that is
 * already there and good is used as it is. Throws a `NextDistroError`, and then leaves nothing behind.
 */
export async function obtainDistribution(setId: NextRomSetId, options: ObtainOptions): Promise<string> {
  const { signal, onProgress, file } = options;
  const folder = path.resolve(options.folder);
  const image = path.join(folder, imageName(setId));
  const archivePartial = path.join(folder, `${setId}.download.partial`);
  const imagePartial = `${image}.partial`;
  const removePartials = () => {
    for (const partial of [archivePartial, imagePartial]) fs.rmSync(partial, { force: true });
  };
  const job = (input: ImageJob) => options.runJob(input, { onProgress, signal });

  if (signal?.aborted) throw cancelledError();
  if (options.appFolder && isInside(folder, options.appFolder)) {
    throw new NextDistroError("insideApp", `${folder} is inside Klive's own folder.`);
  }
  try {
    prepareFolder(folder, setId);
    if (fs.existsSync(image)) {
      await useExisting(image, () => job({ kind: "check", setId, image }));
      return image;
    }
    // --- What a crash may have left
    removePartials();
    const kind = file === undefined ? undefined : userFileKind(file);
    await ensureFreeSpace(folder, setId, file === undefined, options.freeBytes ?? freeBytesOf);

    if (kind === "cim") {
      await fs.promises.copyFile(file!, imagePartial);
      await job({ kind: "check", setId, image: imagePartial });
    } else {
      if (file === undefined) await download(setId, archivePartial, options);
      await job({ kind: "build", setId, archive: file ?? archivePartial, image: imagePartial });
    }
    if (signal?.aborted) throw cancelledError();
    // --- The image is never written to again (D4); a copy of it must be made writable
    fs.chmodSync(imagePartial, 0o444);
    fs.renameSync(imagePartial, image);
    removePartials();
    return image;
  } catch (err) {
    removePartials();
    throw signal?.aborted ? cancelledError() : toDistroError(err, "failed");
  }
}

/** Uses an image that is already there when it is good; nothing else of that name is touched */
async function useExisting(image: string, check: () => Promise<void>): Promise<void> {
  try {
    if (!fs.statSync(image).isFile()) throw new Error("it is not a file");
    await check();
  } catch (err) {
    const error = toDistroError(err, "failed");
    if (error.kind === "cancelled") throw error;
    throw new NextDistroError("foreignFile", `${image} exists and is not the image Klive needs: ${error.message}`, image);
  }
}

async function download(setId: NextRomSetId, target: string, options: ObtainOptions): Promise<void> {
  const total = NEXT_ROM_SETS[setId].distribution.approxDownloadSize;
  const url = nextDistroUrl(setId, options.host);
  try {
    await downloadToFile(plainFetch, url, target, {
      userAgent: options.userAgent,
      signal: options.signal,
      // --- The size is approximate; twice as much is something else
      maxBytes: total * 2,
      what: url,
      onProgress: ({ receivedBytes }) => options.onProgress?.({ step: "download", done: receivedBytes, total })
    });
  } catch (err) {
    if (isDownloadCancelled(err)) throw cancelledError();
    if (err instanceof DownloadHttpError) throw new NextDistroError("http", err.message, err.status);
    if (err instanceof DownloadTooLargeError) throw new NextDistroError("wrongContents", err.message);
    throw toDistroError(err, "network");
  }
}

/** Makes the folder and proves that it can be written to */
function prepareFolder(folder: string, setId: NextRomSetId): void {
  const probe = path.join(folder, `${setId}.write-test.partial`);
  try {
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(probe, "");
    fs.rmSync(probe, { force: true });
  } catch (err) {
    throw toDistroError(err, "noPermission");
  }
}

function userFileKind(file: string): "gzip" | "zip" | "cim" {
  let kind: ReturnType<typeof fileKind>;
  try {
    kind = fileKind(file);
  } catch (err) {
    throw new NextDistroError("unreadable", err instanceof Error ? err.message : String(err));
  }
  if (!kind) throw new NextDistroError("unreadable", `${file} is not a .tar.gz, .zip or .cim file.`);
  return kind;
}

async function ensureFreeSpace(
  folder: string,
  setId: NextRomSetId,
  withArchive: boolean,
  freeBytes: (folder: string) => Promise<number>
): Promise<void> {
  const { approxDownloadSize, imageSize } = NEXT_ROM_SETS[setId].distribution;
  const needed = imageSize + (withArchive ? Math.ceil(approxDownloadSize * 1.1) : 0);
  const free = await freeBytes(folder);
  if (free < needed) {
    throw new NextDistroError("noSpace", `${folder} has ${free} bytes free; ${needed} are needed.`, needed);
  }
}

export async function freeBytesOf(folder: string): Promise<number> {
  try {
    const stats = await fs.promises.statfs(folder);
    return stats.bavail * stats.bsize;
  } catch {
    // --- A file system that cannot say: the write itself fails if it must
    return Number.MAX_SAFE_INTEGER;
  }
}

/** Whether a folder is another one or below it, symbolic links followed as far as the folder exists */
function isInside(folder: string, parent: string): boolean {
  const relative = path.relative(realPath(parent), realPath(folder));
  return relative === "" || (relative.split(path.sep)[0] !== ".." && !path.isAbsolute(relative));
}

function realPath(target: string): string {
  try {
    return fs.realpathSync(target);
  } catch {
    const parent = path.dirname(target);
    return parent === target ? target : path.join(realPath(parent), path.basename(target));
  }
}
