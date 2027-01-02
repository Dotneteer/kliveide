import { createHash } from "crypto";

import type { FatFileSystem } from "@common/diskfs/fat";
import { NEXT_ROM_SETS, type NextRomSetId } from "@common/zxnext/romSets";
import { NextDistroError } from "./distroError";

/*
 * What the files of a distribution are, whatever container they come in: an archive as GitLab sends it,
 * or the image Klive made of it.
 */

export type ContentFacts = { fileCount: number; unpackedSize: number; contentSha256: string };

/** Collects the files of a distribution, in any order */
export class ContentDigest {
  private readonly lines: string[] = [];
  private bytes = 0;

  get fileCount(): number {
    return this.lines.length;
  }

  get unpackedSize(): number {
    return this.bytes;
  }

  add(path: string, data: Uint8Array): void {
    this.lines.push(`${path}\0${createHash("sha256").update(data).digest("hex")}\n`);
    this.bytes += data.length;
  }

  facts(): ContentFacts {
    const hash = createHash("sha256");
    for (const line of [...this.lines].sort()) hash.update(line);
    return { fileCount: this.fileCount, unpackedSize: this.bytes, contentSha256: hash.digest("hex") };
  }
}

/** Throws unless the contents are exactly the set's release, naming the other release when it is one */
export function checkContents(setId: NextRomSetId, actual: ContentFacts): void {
  const expected = NEXT_ROM_SETS[setId].distribution;
  if (actual.contentSha256 === expected.contentSha256) return;
  const other = Object.values(NEXT_ROM_SETS).find((set) => set.distribution.contentSha256 === actual.contentSha256);
  if (other) {
    throw new NextDistroError("wrongRelease", `This is ${other.id}, not ${setId}.`, other.id);
  }
  throw new NextDistroError(
    "wrongContents",
    `The files are not those of ${setId}: ${actual.fileCount} files, ${actual.unpackedSize} bytes, ` +
      `sha256 ${actual.contentSha256}; expected ${expected.fileCount} files, ${expected.unpackedSize} bytes, ` +
      `sha256 ${expected.contentSha256}.`
  );
}

/** Every file of a volume, folder by folder */
export function* volumeFiles(volume: FatFileSystem, dir = ""): Generator<{ path: string; data: Uint8Array }> {
  for (const entry of volume.list({ dir })) {
    if (entry.isDirectory) yield* volumeFiles(volume, entry.name);
    else yield { path: entry.name, data: volume.read(entry.name) };
  }
}
