#!/usr/bin/env node
/*
 * Keeps the ZX Spectrum Next's system software out of Klive (`dev/plans/NEXT_DISTRIBUTION_PLAN.md`).
 * System/Next is SpecNext's, and its license does not allow passing its files on: Klive downloads it to the
 * user's computer instead. So no ROM of it and no SD card image may be committed or packaged.
 *
 *   npm run next-files:check                 the files tracked by git (also a unit test)
 *   npm run next-files:check -- <folder>     a packaged app's resources folder (the release build),
 *                                            `.asar` archives included
 *
 * A file fails by its name (a ROM of a set in `nextRomSets.json`, an SD card image) or by its bytes (a ROM
 * under another name). The annotations Klive wrote for these ROMs (`enNextZX.rom.dis`) are its own.
 */
const { createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { existsSync, lstatSync, readdirSync, readFileSync } = require("node:fs");
const { basename, join } = require("node:path");
const { REPO_ROOT } = require("./repo-root.cjs");

const manifest = JSON.parse(readFileSync(join(REPO_ROOT, "src/common/zxnext/nextRomSets.json"), "utf8"));

/** The FPGA cores' boot ROM: GPL, and Klive has no use for it (D11) */
const BOOT_ROMS = [
  { name: "bootrom_ab.bin", size: 8192, sha256: "41d8f328c0e0e7ea050bd783b322b5902177b6eeed7bec4b994529d88e8297a8" },
  { name: "bootrom_ab.bin", size: 8192, sha256: "1f1cb74e33d3707bec358a55e58f80d39699acd167c4a180abea0f32e32a946c" }
];
const ROMS = [
  ...Object.values(manifest).flatMap((set) => Object.entries(set.files).map(([name, info]) => ({ name, ...info }))),
  ...BOOT_ROMS
];
const names = new Set(ROMS.map((rom) => rom.name.toLowerCase()));
const sizes = new Set(ROMS.map((rom) => rom.size));
const hashes = new Map(ROMS.map((rom) => [rom.sha256, rom.name]));

/**
 * Why a file must not be there, or undefined
 * @param file Its path
 * @param size Its size in bytes
 * @param read Reads its bytes; called only for a file as big as one of the ROMs
 */
function nextFileProblem(file, size, read) {
  const name = basename(file.replace(/\\/g, "/")).toLowerCase();
  if (names.has(name)) return "a ROM of the ZX Spectrum Next's system software, by its name";
  if (/\.cim(\.gz)?$/.test(name)) return "an SD card image";
  if (!sizes.has(size)) return undefined;
  const rom = hashes.get(createHash("sha256").update(read()).digest("hex"));
  return rom && `the bytes of ${rom}, a ROM of the ZX Spectrum Next's system software`;
}

/** The problems of files under a root folder, each a line that names the file */
function problemsOf(root, files) {
  const problems = [];
  const check = (file, size, read) => {
    const problem = nextFileProblem(file, size, read);
    if (problem) problems.push(`${file}: ${problem}`);
  };
  for (const file of files) {
    const path = join(root, file);
    // --- A tracked file may be deleted in the working tree; a link is not followed
    const stats = existsSync(path) ? lstatSync(path) : undefined;
    if (!stats?.isFile()) continue;
    check(file, stats.size, () => readFileSync(path));
    if (/\.asar$/i.test(file)) {
      const asar = require("@electron/asar");
      for (const entry of asar.listPackage(path, { isPack: false })) {
        const inner = entry.replace(/^[\\/]/, "");
        const info = asar.statFile(path, inner);
        if (info.size !== undefined) check(`${file}/${inner}`, info.size, () => asar.extractFile(path, inner));
      }
    }
  }
  return problems;
}

/** The problems of the files git tracks */
function trackedProblems() {
  const files = execFileSync("git", ["ls-files", "-z"], { cwd: REPO_ROOT, maxBuffer: 64 * 1024 * 1024 }).toString("utf8");
  return problemsOf(REPO_ROOT, files.split("\0").filter(Boolean));
}

/** The problems of every file in a folder */
function folderProblems(folder) {
  return problemsOf(folder, readdirSync(folder, { recursive: true }).map(String));
}

module.exports = { nextFileProblem, trackedProblems, folderProblems };

if (require.main === module) {
  const folder = process.argv[2];
  const problems = folder ? folderProblems(folder) : trackedProblems();
  if (problems.length) {
    console.error(`These files must not be ${folder ? "in the app" : "in the repository"}:\n  ${problems.join("\n  ")}`);
    process.exit(1);
  }
  console.log(`No ZX Spectrum Next system file ${folder ? `in ${folder}` : "is tracked"}.`);
}
