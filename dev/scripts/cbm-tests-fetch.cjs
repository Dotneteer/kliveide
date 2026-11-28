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
 *
 * Files already present with the expected size are kept, so an interrupted run resumes. The pinned
 * commits make the material reproducible; move them forward deliberately.
 */
const { existsSync, mkdirSync, statSync, writeFileSync, renameSync } = require("node:fs");
const { join } = require("node:path");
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
  }
};

async function fetchFile(source, file) {
  const target = join(source.out, file);
  if (existsSync(target) && statSync(target).size > 0) return false;
  const url = `https://raw.githubusercontent.com/${source.repo}/${source.ref}/${source.dir}/${file}`;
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
  mkdirSync(source.out, { recursive: true });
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
