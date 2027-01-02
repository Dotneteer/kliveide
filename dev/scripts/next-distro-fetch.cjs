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
 *   npm run next-distro:record -- <setId> --ref <branch|tag|commit> [--replace]
 *     Adds a ROM set to `src/common/zxnext/nextRomSets.json`, once, when a Next model needs a new NextZXOS:
 *     resolves the ref to a commit, downloads that release, and records its ROMs (size, sha256, the
 *     CRC-32 of each 16K page) and its `distribution`. Then fill in `nextZxOs` and the `facts` by hand
 *     (proved by `test/zxnext-hw/rom/rom-facts.test.ts`), and run `next-distro:fetch`. A set that is there
 *     is refused without `--replace`, which is for one that has not shipped.
 *
 *   npm run next-distro:record [-- <setId> ...]
 *     Renews the `distribution` entry of sets that are there. The ROMs in the archive must have the
 *     manifest's hashes.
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
const { obtainDistribution, sourceArchiveUrl, nextDistroHost } = main("next-distro/obtainDistribution.ts");
const { archiveFiles, runImageJob, cardDate } = main("next-distro/imageJob.ts");
const { ContentDigest } = main("next-distro/distroContents.ts");
const { CardImageBuilder } = main("next-distro/cardImage.ts");
const { plainFetch } = main("next-distro/plainFetch.ts");
const { downloadToFile } = main("tool-install/download.ts");

const { nextRomPageCrcs } = require(join(REPO_ROOT, "src/common/zxnext/romSets.ts"));

const PROJECT = "thesmog358/tbblue";
const ROM_DIR = "machines/next";
const ROM_FILES = ["enNextZX.rom", "enNxtmmc.rom", "enNextMf.rom", "enAltZX.rom", "enNextLG.rom"];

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

const sha256Of = (data) => createHash("sha256").update(data).digest("hex");

/** A ref as a commit, through Git's endpoint: GitLab's REST API limits anonymous callers */
function resolveRef(ref) {
  if (/^[0-9a-f]{40}$/i.test(ref)) return ref.toLowerCase();
  const { execFileSync } = require("node:child_process");
  const lines = execFileSync("git", ["ls-remote", `https://gitlab.com/${PROJECT}.git`, ref], { encoding: "utf8" }).split(/\r?\n/);
  const line = lines.find((l) => l.endsWith(`refs/heads/${ref}`) || l.endsWith(`refs/tags/${ref}`));
  if (!line) throw new Error(`'${ref}' is neither a branch nor a tag of ${PROJECT}.`);
  return line.split(/\s+/)[0];
}

/** The manifest entry of a new set, before its release is read: its `files` are found in the archive */
function newSet(ref, previous) {
  return {
    nextZxOs: "",
    ...previous,
    source: { project: PROJECT, ref, commit: resolveRef(ref), dir: ROM_DIR },
    fetched: new Date().toISOString().slice(0, 10),
    files: undefined,
    facts: previous?.facts ?? {}
  };
}

async function recordSet(setId, set) {
  const folder = mkdtempSync(join(tmpdir(), "klive-next-distro-"));
  try {
    const archive = join(folder, "archive");
    const url = sourceArchiveUrl(set.source, host);
    const { bytes } = await downloadToFile(plainFetch, url, archive, { userAgent: USER_AGENT, what: url });
    const date = commitDate(archive);
    const image = join(folder, `${setId}.cim`);
    const builder = new CardImageBuilder(image, set.source.ref.toUpperCase(), cardDate(date));
    const digest = new ContentDigest();
    const missing = new Map(ROM_FILES.map((name) => [`${set.source.dir}/${name}`, name]));
    const files = {};
    for await (const file of archiveFiles(archive)) {
      digest.add(file.path, file.data);
      builder.addFile(file.path, file.data);
      const rom = missing.get(file.path);
      const sha256 = rom && sha256Of(file.data);
      if (rom && (!set.files || set.files[rom].sha256 === sha256)) {
        missing.delete(file.path);
        files[rom] = { size: file.data.length, sha256, pages: nextRomPageCrcs(file.data) };
      }
    }
    if (missing.size) throw new Error(`these ROMs are missing or not the manifest's: ${[...missing.keys()].join(", ")}`);
    await builder.save();
    const { fileCount, unpackedSize, contentSha256 } = digest.facts();
    const manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
    manifest[setId] = { ...set, files: Object.fromEntries(ROM_FILES.map((name) => [name, files[name]])) };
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
  const refAt = args.indexOf("--ref");
  const ref = refAt < 0 ? undefined : args.splice(refAt, 2)[1];
  const wanted = args.filter((arg) => !arg.startsWith("-"));
  if (refAt >= 0) {
    const [setId] = wanted;
    if (!record || !ref || wanted.length !== 1 || !/^[a-z0-9][a-z0-9.-]*$/.test(setId)) {
      throw new Error("Usage: npm run next-distro:record -- <setId> --ref <branch|tag|commit> [--replace]");
    }
    if (manifest[setId] && !args.includes("--replace")) {
      throw new Error(`'${setId}' is in the manifest already; --replace is for a set that has not shipped`);
    }
    manifest[setId] = newSet(ref, manifest[setId]);
  }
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
