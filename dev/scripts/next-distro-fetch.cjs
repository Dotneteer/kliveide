#!/usr/bin/env node
/*
 * Gets the ZX Spectrum Next distributions for tests and tools, the way the app does
 * (`dev/plans/NEXT_DISTRIBUTION_PLAN.md`, D12).
 *
 *   npm run next-distro:fetch [-- <setId> ...]
 *     Downloads each set's release from SpecNext's GitLab at its pinned commit, makes the base image
 *     `.local/next-distro/<setId>.cim` (git-ignored) and checks it. An image that is already there and
 *     good is kept.
 *
 *   npm run next-distro:record [-- <setId> ...]
 *     Downloads the release and writes what it is into the set's `distribution` entry of
 *     `src/common/zxnext/nextRomSets.json`: run once when a ROM set is added. The set's ROMs in the
 *     archive must have the manifest's hashes. Review the change, then run `next-distro:fetch`.
 *
 * `KLIVE_NEXT_DISTRO_LOCAL` names another folder, `KLIVE_NEXT_DISTRO_BASE_URL` another server (tests).
 * The distribution is SpecNext's, under the Next License: never commit it, publish it or upload it from CI.
 */
const { createHash } = require("node:crypto");
const { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { registerTsRuntime } = require("./lib/ts-runtime.cjs");
const { REPO_ROOT } = require("./repo-root.cjs");

const MANIFEST = join(REPO_ROOT, "src/common/zxnext/nextRomSets.json");
const LOCAL = process.env.KLIVE_NEXT_DISTRO_LOCAL || join(REPO_ROOT, ".local/next-distro");
const USER_AGENT = "klive-ide-dev";

registerTsRuntime();
const main = (file) => require(join(REPO_ROOT, "src/main", file));
const { obtainDistribution, nextDistroUrl, nextDistroHost } = main("next-distro/obtainDistribution.ts");
const { archiveFiles, runImageJob, cardDate } = main("next-distro/imageJob.ts");
const { ContentDigest } = main("next-distro/distroContents.ts");
const { CardImageBuilder } = main("next-distro/cardImage.ts");
const { plainFetch } = main("next-distro/plainFetch.ts");
const { downloadToFile } = main("tool-install/download.ts");

const host = nextDistroHost(false);
const seconds = (from) => `${((Date.now() - from) / 1000).toFixed(1)} s`;

async function fetchSet(setId) {
  const started = {};
  const ended = {};
  const image = await obtainDistribution(setId, {
    folder: LOCAL,
    userAgent: USER_AGENT,
    host,
    runJob: runImageJob,
    onProgress: ({ step }) => {
      started[step] ??= Date.now();
      ended[step] = Date.now();
    }
  });
  const steps = Object.keys(started).map((step) => `${step} ${((ended[step] - started[step]) / 1000).toFixed(1)} s`);
  return `${image}, ${statSync(image).size} bytes (${steps.join(", ")})`;
}

async function recordSet(setId, set) {
  const folder = mkdtempSync(join(tmpdir(), "klive-next-distro-"));
  try {
    const archive = join(folder, "archive");
    const url = nextDistroUrl(setId, host);
    const { bytes } = await downloadToFile(plainFetch, url, archive, { userAgent: USER_AGENT, what: url });
    const date = commitDate(archive);
    const image = join(folder, `${setId}.cim`);
    const builder = new CardImageBuilder(image, set.source.ref.toUpperCase(), cardDate(date));
    const digest = new ContentDigest();
    const roms = new Map(Object.entries(set.files).map(([name, info]) => [`${set.source.dir}/${name}`, info.sha256]));
    for await (const file of archiveFiles(archive)) {
      digest.add(file.path, file.data);
      builder.addFile(file.path, file.data);
      if (createHash("sha256").update(file.data).digest("hex") === roms.get(file.path)) roms.delete(file.path);
    }
    if (roms.size) throw new Error(`these ROMs are missing or not the manifest's: ${[...roms.keys()].join(", ")}`);
    await builder.save();
    const { fileCount, unpackedSize, contentSha256 } = digest.facts();
    const manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
    manifest[setId].distribution = {
      fileCount,
      unpackedSize,
      approxDownloadSize: bytes,
      contentSha256,
      date,
      imageSize: statSync(image).size
    };
    writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
    return JSON.stringify(manifest[setId].distribution);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** The date of the archive's first entry: GitLab gives every entry the commit's */
function commitDate(archive) {
  const { gunzipSync, constants } = require("node:zlib");
  const head = gunzipSync(readFileSync(archive).subarray(0, 65536), { finishFlush: constants.Z_SYNC_FLUSH });
  const mtime = Number.parseInt(head.toString("latin1", 136, 148), 8);
  if (!(mtime > 0)) throw new Error("the archive's first entry has no date");
  return new Date(mtime * 1000).toISOString();
}

async function run() {
  const args = process.argv.slice(2);
  const record = args.includes("--record");
  const manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
  const wanted = args.filter((arg) => !arg.startsWith("-"));
  for (const setId of wanted) if (!manifest[setId]) throw new Error(`'${setId}' is not a ROM set in ${MANIFEST}`);
  let failed = false;
  for (const setId of wanted.length ? wanted : Object.keys(manifest)) {
    const from = Date.now();
    try {
      const result = await (record ? recordSet(setId, manifest[setId]) : fetchSet(setId));
      console.log(`${setId}: ${result}, ${seconds(from)}`);
    } catch (err) {
      console.error(`${setId}: ${err.message}`);
      failed = true;
    }
  }
  process.exit(failed ? 1 : 0);
}

run().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
