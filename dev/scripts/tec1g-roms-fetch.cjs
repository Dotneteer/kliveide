#!/usr/bin/env node
/*
 * Fetches the TEC-1G's MON3 v1.6 image into the git-ignored `.local/tec1g/` for the tests
 * (`dev/plans/TEC1G_PLAN.md` §0.2, D2). MON3 is GPL-3.0 in Mark Jelic's repository, but Klive does not ship it until
 * open question Q2 (the origin of its disassembler) is answered, so the machine takes the user's image and the tests
 * take this copy. Nothing fetched here is committed.
 *
 *   npm run tec1g-roms:fetch      .local/tec1g/mon3.rom (16 KB), checked against the SHA-1 in `Tec1gRoms.ts`
 *
 * A file already present with the right SHA-1 is kept, and a download that fails for a passing reason is
 * tried again (`fetch-retry.cjs`). The commit is pinned; move it forward deliberately.
 */
const { createHash } = require("node:crypto");
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { fetchWithRetry } = require("./fetch-retry.cjs");
const { REPO_ROOT } = require("./repo-root.cjs");

const COMMIT = "f67f3ca5e5ca769a2f0dbad156c9da68532234ab";
const FILES = [
  {
    url: `https://raw.githubusercontent.com/MarkJelic/TEC-1G/${COMMIT}/ROMs/MON3/MON3-1G_BC25-16.bin`,
    out: "mon3.rom",
    sha1: "90a32688474edcaf939c47aa2be8f33ac867b357"
  }
];

const LOCAL = join(REPO_ROOT, ".local/tec1g");
const sha1 = (bytes) => createHash("sha1").update(bytes).digest("hex");

async function main() {
  mkdirSync(LOCAL, { recursive: true });
  for (const file of FILES) {
    const target = join(LOCAL, file.out);
    if (existsSync(target) && sha1(readFileSync(target)) === file.sha1) {
      console.log(`${file.out}: present`);
      continue;
    }
    const bytes = await fetchWithRetry(file.url);
    if (sha1(bytes) !== file.sha1) throw new Error(`${file.url}: SHA-1 ${sha1(bytes)}, expected ${file.sha1}`);
    writeFileSync(target, bytes);
    console.log(`${file.out}: fetched (${bytes.length} bytes)`);
  }
}

main().catch((error) => {
  console.error(error.message ?? error);
  process.exitCode = 1;
});
