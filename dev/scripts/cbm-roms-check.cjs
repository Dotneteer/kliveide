#!/usr/bin/env node
/*
 * Checks the shipped Commodore ROMs against their manifest (`dev/plans/commodore/COMMODORE_PLAN.md` §0.2):
 * every image in `src/common/commodore/cbmRomSets.json` is present in `src/public/roms/commodore/` with
 * the recorded size, CRC-32 and SHA-1, and the folder holds no unlisted image.
 *
 *   npm run cbm-roms:check
 *
 * The same checks run as a unit test (`test/machines/cbm-rom-sets.test.ts`).
 */
const { existsSync, readFileSync, readdirSync } = require("node:fs");
const { createHash } = require("node:crypto");
const { join } = require("node:path");
const { REPO_ROOT } = require("./repo-root.cjs");

const MANIFEST = join(REPO_ROOT, "src/common/commodore/cbmRomSets.json");
const ROM_ROOT = join(REPO_ROOT, "src/public/roms/commodore");

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, "0");
}

function main() {
  const manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
  let failures = 0;
  const listed = new Set();
  for (const [id, rom] of Object.entries(manifest)) {
    listed.add(rom.file);
    const path = join(ROM_ROOT, rom.file);
    if (!existsSync(path)) {
      console.log(`${id}: MISSING (${rom.file})`);
      failures++;
      continue;
    }
    const bytes = readFileSync(path);
    const sha1 = createHash("sha1").update(bytes).digest("hex");
    const ok = bytes.length === rom.size && crc32(bytes) === rom.crc32 && sha1 === rom.sha1;
    if (!ok) failures++;
    console.log(`${id}: ${ok ? "ok" : "MISMATCH"}`);
  }
  for (const name of readdirSync(ROM_ROOT).filter((file) => file.endsWith(".rom"))) {
    if (!listed.has(name)) {
      console.log(`${name}: NOT IN THE MANIFEST`);
      failures++;
    }
  }
  if (failures) {
    console.error(`${failures} problem(s).`);
    process.exit(1);
  }
}

main();
