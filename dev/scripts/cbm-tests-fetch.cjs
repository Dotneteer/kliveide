#!/usr/bin/env node
/*
 * Fetches the Commodore plan's external test material into the git-ignored `.local/commodore/`
 * (`dev/plans/commodore/COMMODORE_PLAN.md` §0.1 "Test material", decision D16). Nothing fetched here is
 * committed.
 *
 *   npm run cbm-tests:fetch                  everything below
 *   npm run cbm-tests:fetch -- harte         Tom Harte's SingleStepTests 65x02, 6502/v1 (MIT, ~1.08 GB:
 *                                            256 files of 10,000 single-instruction cases) into
 *                                            .local/commodore/harte/6502/v1/
 *   npm run cbm-tests:fetch -- dormann       Klaus Dormann's 6502 functional test binary and listing
 *                                            (GPL-3, never committed) into .local/commodore/dormann/
 *   npm run cbm-tests:fetch -- vice          VICE's testprogs (the libsidplayfp mirror): VICII/ and CIA/ without the
 *                                            photos of real screens (.jpg, screenshots/), Lorenz-2.15's programs
 *                                            (general/Lorenz-2.15/src/*.prg, ~1.4 MB) and readme, SID/ (~2.4 MB),
 *                                            the mouse and joystick programs (mouse/, joystick/, ~0.3 MB), the 1541's
 *                                            (drive/ without pictures, ~7.5 MB), the VIC-20's (VIC20/ without photos,
 *                                            and interrupts/irqnmi/), the testbench's self-test, and its readme,
 *                                            x64sc's and xvic's test lists and their published results, into
 *                                            .local/commodore/vice-testprogs/ (~31 MB, never committed)
 *   npm run cbm-tests:fetch -- krill         Krill's Loader, repository version 194 (CSDb, 2.0 MB zip, its prebuilt
 *                                            test disks among it) into .local/commodore/loaders/krill/, unpacked in x/
 *   npm run cbm-tests:fetch -- spindle       Spindle 3.1 by lft (MIT, 0.98 MB zip) into .local/commodore/loaders/spindle/
 *   npm run cbm-tests:fetch -- bitfire       Bitfire by Bitbreaker (BSD-3-Clause, ~2 MB) into
 *                                            .local/commodore/loaders/bitfire/src/
 *                                            The three fast loaders are the 1541's loader tests (DRIVE_1541.md step
 *                                            6g6), fetched by the author's permission of 2026-12-03.
 *
 * Files already present with the expected size are kept, so an interrupted run resumes. The pinned
 * commits make the material reproducible; move them forward deliberately.
 */
const { createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { existsSync, mkdirSync, readFileSync, statSync, writeFileSync, renameSync } = require("node:fs");
const { dirname, join } = require("node:path");
const { REPO_ROOT } = require("./repo-root.cjs");

const LOCAL = join(REPO_ROOT, ".local/commodore");

const SOURCES = {
  harte: {
    repo: "SingleStepTests/65x02",
    // --- Pinned 2026-11-28 (the head of main, committed 2025-05-10)
    ref: "2f6980a2d95757486c7bee24355c360e40e2a224",
    dir: "6502/v1",
    files: Array.from({ length: 256 }, (_, op) => `${op.toString(16).padStart(2, "0")}.json`),
    out: join(LOCAL, "harte/6502/v1")
  },
  dormann: {
    repo: "Klaus2m5/6502_65C02_functional_tests",
    // --- Pinned 2026-11-28 (the head of master, committed 2020-01-05)
    ref: "7954e2dbb49c469ea286070bf46cdd71aeb29e4b",
    dir: "bin_files",
    files: ["6502_functional_test.bin", "6502_functional_test.lst"],
    out: join(LOCAL, "dormann")
  },
  vice: {
    repo: "libsidplayfp/VICE-testprogs",
    // --- Pinned 2026-11-29 (the head of master, committed 2026-10-27)
    ref: "e7aa2aab2e5ac4208fcd53acd4bb237902149e4f",
    dir: "",
    // --- Listed from the pinned tree when fetched
    list: (path) =>
      ((path.startsWith("VICII/") || path.startsWith("CIA/")) && !/\.jpe?g$/i.test(path) && !path.includes("/screenshots/")) ||
      // --- Lorenz's CPU/CIA suite (Phase 5's proof): the programs the test list runs, and its readme
      /^general\/Lorenz-2\.15\/src\/[^/]+\.prg$/i.test(path) ||
      // --- The control-port devices' programs (interactive: probes compared with x64sc, Phase 5)
      // --- The SID's tests (Phase 5; the paddle programs are among them), and the other control-port devices'
      // --- programs (interactive: probes compared with x64sc)
      ["SID/", "mouse/", "joystick/"].some((folder) => path.startsWith(folder)) ||
      // --- The 1541's tests (Phase 6, DRIVE_1541.md §8: 1541-testsuite, viavarious, rpm, skew, openbus, ...; ~7.5 MB)
      (path.startsWith("drive/") && !/\.(jpe?g|png)$/i.test(path)) ||
      // --- The VIC-20's tests (Phase 9, VIC20.md §10), and the testbench's own pass/fail programs and cartridges
      (path.startsWith("VIC20/") && !/\.jpe?g$/i.test(path)) ||
      path.startsWith("interrupts/irqnmi/") ||
      /^testbench\/selftest\/(references\/)?vic20-/.test(path) ||
      [
        "general/Lorenz-2.15/readme.txt",
        "testbench/readme.txt",
        "testbench/x64sc-testlist.txt",
        "testbench/results/x64sc-r45942-result.txt",
        "testbench/xvic-testlist.txt",
        "testbench/results/xvic-r45942-result.txt"
      ].includes(path),
    out: join(LOCAL, "vice-testprogs")
  },
  // --- The fast loaders (DRIVE_1541.md step 6g6). An archive is pinned by its SHA-256 and unpacked into x/
  krill: {
    archive: "https://csdb.dk/getinternalfile.php/238373/loader-v194.zip",
    sha256: "c273980bb81eb5b16e6163869cec147fc76e27bdba6d03e8a3438b8251aa00f1",
    out: join(LOCAL, "loaders/krill")
  },
  spindle: {
    archive: "https://hd0.linusakesson.net/files/spindle-3.1.zip",
    sha256: "4abbf757ed550d1da7aac3d9f04cf10566a1f6e9079780e02f84cfd4a164431b",
    out: join(LOCAL, "loaders/spindle")
  },
  bitfire: {
    repo: "bboxy/bitfire",
    // --- Pinned 2026-12-03 (the head of master, pushed 2026-11-26); its packer's submodule is not fetched
    ref: "771f230f45ec5d1cb419fcb3d30ec9652ee598b2",
    dir: "",
    list: () => true,
    out: join(LOCAL, "loaders/bitfire/src")
  }
};

/** An archive source: downloaded once, checked against its SHA-256, unpacked into `x/` */
async function fetchArchive(name, source) {
  mkdirSync(source.out, { recursive: true });
  const file = join(source.out, source.archive.split("/").pop());
  if (!existsSync(file)) {
    const response = await fetch(source.archive);
    if (!response.ok) throw new Error(`${source.archive}: HTTP ${response.status}`);
    writeFileSync(`${file}.partial`, Buffer.from(await response.arrayBuffer()));
    renameSync(`${file}.partial`, file);
  }
  const sha256 = createHash("sha256").update(readFileSync(file)).digest("hex");
  if (sha256 !== source.sha256) throw new Error(`${file}: SHA-256 ${sha256}, expected ${source.sha256}`);
  if (!existsSync(join(source.out, "x"))) execFileSync("unzip", ["-q", "-o", file, "-d", join(source.out, "x")]);
  console.log(`${name}: ${file} (checked) -> ${join(source.out, "x")}`);
}

/** The files of a source with a `list` filter: the pinned commit's tree, through GitHub's API */
async function listFiles(source) {
  const url = `https://api.github.com/repos/${source.repo}/git/trees/${source.ref}?recursive=1`;
  const response = await fetch(url, { headers: { accept: "application/vnd.github+json" } });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const tree = await response.json();
  if (tree.truncated) throw new Error(`${url}: the tree listing is truncated`);
  return tree.tree.filter((entry) => entry.type === "blob" && source.list(entry.path)).map((entry) => entry.path);
}

async function fetchFile(source, file) {
  const target = join(source.out, file);
  if (existsSync(target) && statSync(target).size > 0) return false;
  mkdirSync(dirname(target), { recursive: true });
  const path = source.dir ? `${source.dir}/${file}` : file;
  const url = `https://raw.githubusercontent.com/${source.repo}/${source.ref}/${path.split("/").map(encodeURIComponent).join("/")}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const partial = `${target}.partial`;
  writeFileSync(partial, bytes);
  renameSync(partial, target);
  return true;
}

async function fetchSource(name) {
  const source = SOURCES[name];
  if (source.archive) return fetchArchive(name, source);
  mkdirSync(source.out, { recursive: true });
  source.files ??= await listFiles(source);
  let fetched = 0;
  // --- A few downloads at a time: the Harte set is 256 files
  const queue = [...source.files];
  const workers = Array.from({ length: 6 }, async () => {
    while (queue.length) {
      const file = queue.shift();
      if (await fetchFile(source, file)) {
        fetched++;
        process.stdout.write(`\r${name}: ${fetched} fetched`);
      }
    }
  });
  await Promise.all(workers);
  console.log(`\r${name}: ${fetched} fetched, ${source.files.length - fetched} already present -> ${source.out}`);
}

async function main() {
  const wanted = process.argv.slice(2).filter((arg) => !arg.startsWith("-"));
  const names = wanted.length ? wanted : Object.keys(SOURCES);
  for (const name of names) {
    if (!SOURCES[name]) throw new Error(`Unknown test material '${name}'. Expected: ${Object.keys(SOURCES).join(", ")}.`);
    await fetchSource(name);
  }
}

module.exports = { LOCAL, SOURCES };

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
