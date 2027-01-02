#!/usr/bin/env node
/*
 * Copies one file out of a fetched ZX Spectrum Next distribution, for reading or trying it on this computer:
 * the files are SpecNext's or their authors', so they are not in the repository, and a copy must not be committed.
 *
 *   node dev/scripts/next-distro/copy-file.cjs <setId> <path in the distribution> <target file>
 */
const { writeFileSync } = require("node:fs");
const { readDistroFile } = require("./images.cjs");

const [setId, file, target] = process.argv.slice(2);
if (!target) {
  console.error("Usage: node dev/scripts/next-distro/copy-file.cjs <setId> <path in the distribution> <target file>");
  process.exit(1);
}
writeFileSync(target, readDistroFile(setId, file));
console.log(`${target} <- ${setId}:${file}`);
