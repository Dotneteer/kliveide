#!/usr/bin/env node
/*
 * Writes the committed sample of Tom Harte's 6502 tests, `test/m6502-hw/harte-sample/6502-v1-sample.json.gz`
 * (`dev/plans/commodore/CPU_6502_CORE.md` §4, test 1): 16 cases per opcode, every 625th case of each file
 * (a fixed choice, so a re-run gives the same bytes), from the full set fetched by
 * `npm run cbm-tests:fetch -- harte`. The sample keeps the MIT notice beside it (LICENSE in that folder).
 *
 *   node dev/scripts/m6502-harte-sample.cjs
 */
const { existsSync, readFileSync, writeFileSync, mkdirSync } = require("node:fs");
const { join } = require("node:path");
const { gzipSync } = require("node:zlib");
const { REPO_ROOT } = require("./repo-root.cjs");

const SOURCE = join(REPO_ROOT, ".local/commodore/harte/6502/v1");
const OUT_DIR = join(REPO_ROOT, "test/m6502-hw/harte-sample");
const OUTPUT = join(OUT_DIR, "6502-v1-sample.json.gz");
const PER_OPCODE = 16;
const STRIDE = 625;

if (!existsSync(join(SOURCE, "ff.json"))) {
  console.error("Harte's tests are not fetched: run npm run cbm-tests:fetch -- harte");
  process.exit(1);
}

const sample = [];
for (let opcode = 0; opcode < 256; opcode++) {
  const cases = JSON.parse(readFileSync(join(SOURCE, `${opcode.toString(16).padStart(2, "0")}.json`), "utf8"));
  for (let i = 0; i < PER_OPCODE; i++) sample.push(cases[i * STRIDE]);
}
mkdirSync(OUT_DIR, { recursive: true });
// --- mtime 0 in the gzip header: the same input always gives the same bytes
writeFileSync(OUTPUT, gzipSync(Buffer.from(JSON.stringify(sample)), { level: 9 }));
console.log(`Wrote ${sample.length} cases to ${OUTPUT}`);
