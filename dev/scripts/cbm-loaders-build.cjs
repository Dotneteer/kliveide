#!/usr/bin/env node
/*
 * Builds the test disks of the published fast loaders that ship none (DRIVE_1541.md step 6g6), from the sources
 * `npm run cbm-tests:fetch -- spindle bitfire` put into the git-ignored `.local/commodore/loaders/`. Nothing here is
 * committed; `test/drive-hw/published-loaders.test.ts` skips a loader whose disk is missing.
 *
 *   npm run cbm-loaders:build                 both
 *   npm run cbm-loaders:build -- spindle      Spindle 3.1's tools (cc, xa) and its `examples/spin` slideshow
 *                                             -> .local/commodore/loaders/spindle/spin.d64
 *   npm run cbm-loaders:build -- bitfire      Bitfire's loader and d64write (cc, acme) and its benchmark
 *                                             -> .local/commodore/loaders/bitfire/benchmark.d64
 *
 * The tools it runs (installed by the author's permission of 2026-12-03, e.g. `brew install xa acme`): a C compiler,
 * xa 2.4 and acme 0.97 (both GPL-2.0, only run). Krill's Loader needs nothing: its test disk is prebuilt.
 *
 * Bitfire's benchmark is upstream's `benchmark/checksum.asm` with two local changes, because its own disk boots a
 * program packed by the salvador packer (a git submodule the fetch leaves out) from track 18: the program is written
 * as an ordinary file behind a `10 SYS2304` line, and, to make room for it, it loads 21 files instead of 22 (the last,
 * a second copy of `e`). Its packed files (`files/*.lz`) are upstream's own.
 */
const { execFileSync } = require("node:child_process");
const { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { LOCAL } = require("./cbm-tests-fetch.cjs");

const LOADERS = join(LOCAL, "loaders");

function run(command, args, cwd) {
  execFileSync(command, args, { cwd, stdio: ["ignore", "ignore", "inherit"] });
}

function needs(dir, name) {
  if (!existsSync(dir)) throw new Error(`${dir} is missing: run npm run cbm-tests:fetch -- ${name} first.`);
}

function buildSpindle() {
  const root = join(LOADERS, "spindle/x/spindle-3.1");
  needs(root, "spindle");
  run("make", ["CC=cc", "mkheader", "spin"], join(root, "src"));
  const example = join(root, "examples/spin");
  rmSync(join(example, "disk.d64"), { force: true });
  run("make", [], example);
  copyFileSync(join(example, "disk.d64"), join(LOADERS, "spindle/spin.d64"));
  console.log(`spindle -> ${join(LOADERS, "spindle/spin.d64")}`);
}

function buildBitfire() {
  const root = join(LOADERS, "bitfire/src");
  needs(root, "bitfire");
  run("make", ["--no-print-directory", "-C", "d64write"], root);
  run("make", ["--no-print-directory", "-C", "loader"], root);
  const bench = join(root, "benchmark");
  // --- 21 files instead of 22 (the tables keep the original order, so the last one goes)
  const source = readFileSync(join(bench, "checksum.asm"), "utf8");
  const changed = source.replace(/^num_files\t= \$16$/m, "num_files\t= $15");
  if (changed === source) throw new Error("Bitfire's checksum.asm no longer sets num_files = $16");
  writeFileSync(join(bench, "checksum-klive.asm"), changed);
  run("acme", ["-f", "cbm", "-o", "benchmark", "checksum-klive.asm"], bench);
  // --- 10 SYS2304 at $0801, padded to the program's $0900
  const program = readFileSync(join(bench, "benchmark"));
  if (program[0] !== 0x00 || program[1] !== 0x09) throw new Error("Bitfire's benchmark no longer starts at $0900");
  const basic = Buffer.alloc(0x0900 - 0x0801);
  Buffer.from([0x0b, 0x08, 0x0a, 0x00, 0x9e, ...Buffer.from("2304"), 0, 0, 0]).copy(basic);
  writeFileSync(join(bench, "klive-run"), Buffer.concat([Buffer.from([0x01, 0x08]), basic, program.subarray(2)]));
  const disk = join(LOADERS, "bitfire/benchmark.d64");
  rmSync(disk, { force: true });
  const files = [..."abcdefghijklmnopqr", "b", "b", "b"].flatMap((f) => ["-b", `files/${f}.lz`]);
  run(join(root, "d64write/d64write"), ["-c", disk, "-h", "oxyron", "-i", "<3", "-s", "klive-run", ...files], bench);
  console.log(`bitfire -> ${disk}`);
}

const BUILDS = { spindle: buildSpindle, bitfire: buildBitfire };

try {
  const wanted = process.argv.slice(2).filter((arg) => !arg.startsWith("-"));
  for (const name of wanted.length ? wanted : Object.keys(BUILDS)) {
    if (!BUILDS[name]) throw new Error(`Unknown loader '${name}'. Expected: ${Object.keys(BUILDS).join(", ")}.`);
    BUILDS[name]();
  }
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
