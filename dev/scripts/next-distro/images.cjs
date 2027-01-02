/*
 * The ZX Spectrum Next distributions for Klive's developer tools: the base images `npm run next-distro:fetch`
 * makes in the git-ignored `.local/next-distro/` (`KLIVE_NEXT_DISTRO_LOCAL` names another folder), the SD
 * cards made from them and the ROMs in them (`dev/plans/NEXT_DISTRIBUTION_PLAN.md`, D5, D12).
 */
const { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync } = require("node:fs");
const { dirname, join } = require("node:path");
const { registerTsRuntime } = require("../lib/ts-runtime.cjs");
const { REPO_ROOT } = require("../repo-root.cjs");

const LOCAL = process.env.KLIVE_NEXT_DISTRO_LOCAL || join(REPO_ROOT, ".local/next-distro");

/** Where a set's base image is, or undefined when it was not fetched */
function localImage(setId) {
  const manifest = JSON.parse(readFileSync(join(REPO_ROOT, "src/common/zxnext/nextRomSets.json"), "utf8"));
  const file = join(LOCAL, `${setId}.cim`);
  return existsSync(file) && statSync(file).size === manifest[setId].distribution.imageSize ? file : undefined;
}

/** A set's base image; throws, naming the command, when it was not fetched */
function requiredImage(setId) {
  const image = localImage(setId);
  if (!image) throw new Error(`No ${setId} distribution in ${LOCAL}: run npm run next-distro:fetch`);
  return image;
}

/** Makes an SD card of an image: a copy that can be written to (a base image is read-only) */
function copyNextCard(source, target) {
  mkdirSync(dirname(target), { recursive: true });
  rmSync(target, { force: true });
  copyFileSync(source, target);
  chmodSync(target, 0o644);
}

/** The bytes of any file of a set's distribution, by its path in it (`demos/scrollnutter/ScrollNutter.nex`) */
function readDistroFile(setId, file) {
  registerTsRuntime();
  const { withImage } = require(join(REPO_ROOT, "src/main/next-distro/cimReader.ts"));
  return withImage(requiredImage(setId), (volume) => volume.read(file));
}

/**
 * The bytes of a ROM by its path under `src/public/roms`: a Next ROM out of its set's image
 * (`zxnext/<setId>/<rom>`), any other from the file
 */
function readRom(file) {
  registerTsRuntime();
  const { readPublicNextRom } = require(join(REPO_ROOT, "src/main/next-distro/distributionRoms.ts"));
  return (
    readPublicNextRom(`roms/${file}`, requiredImage) ??
    new Uint8Array(readFileSync(join(REPO_ROOT, "src/public/roms", file)))
  );
}

/**
 * The Next model a new project starts on (`NEW_PROJECT_NEXT_PROFILE_ID`) and its working copy's file
 * name and ROM set, read from `nextProfiles.ts` (`test/scripts/next-distro-images.test.ts` pins them)
 */
function defaultNextModel() {
  const source = readFileSync(join(REPO_ROOT, "src/emu/machines/zxNext/nextProfiles.ts"), "utf8");
  const id = /NEW_PROJECT_NEXT_PROFILE_ID\s*:\s*NextProfileId\s*=\s*"([^"]+)"/.exec(source)?.[1];
  const block = id && new RegExp(`"${id}":\\s*\\{([^}]*)\\}`).exec(source)?.[1];
  const field = (name) => block && new RegExp(`${name}:\\s*"([^"]+)"`).exec(block)?.[1];
  const workingCopy = field("sdWorkingCopy");
  const romSet = field("romSet");
  if (!id || !workingCopy || !romSet) throw new Error("Cannot read the default Next model from nextProfiles.ts");
  return { id, workingCopy, romSet };
}

/**
 * The card a developer tool gives a run of the IDE on the default Next model: `override` (a card the
 * developer names), else the fetched base image, else undefined. Copy it with `copyNextCard`
 */
function defaultNextCard(override) {
  if (override) return existsSync(override) ? override : undefined;
  return localImage(defaultNextModel().romSet);
}

module.exports = { LOCAL, copyNextCard, defaultNextCard, defaultNextModel, localImage, readDistroFile, readRom, requiredImage };
