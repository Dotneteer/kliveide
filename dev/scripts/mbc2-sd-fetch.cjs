#!/usr/bin/env node
/*
 * Fetches the Z80-MBC2's own SD card into the git-ignored `.local/z80-mbc2/sd`, where `test/mbc2-hw/software.test.ts`
 * finds it (`dev/plans/Z80_MBC2_PLAN.md` §5.2). The card holds other people's software: never ship it, commit it or fetch it in CI
 * (decision D2).
 *
 *   npm run mbc2-sd:fetch                      6 MB from the designer's page on hackaday.io, 403 MB unpacked
 *   npm run mbc2-sd:fetch -- --zip <file>      from a copy you already have
 *
 * Only the files in the card's root are taken, and nothing in the folder already is overwritten: the disks may hold
 * your work.
 */
const { createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const { REPO_ROOT } = require("./repo-root.cjs");

const URL = "https://cdn.hackaday.io/files/1599736844284832/SD-S220718-R290823-v2.zip";
// --- `dev/research/z80-mbc2/README.md` §1
const SHA1 = "fef52bbde4702338bde93a0e26ea93d35bb24de7";
const OUT = process.env.MBC2_SD_OUT ? resolve(process.env.MBC2_SD_OUT) : join(REPO_ROOT, ".local/z80-mbc2/sd");

async function main() {
  const at = process.argv.indexOf("--zip");
  const given = at >= 0 ? process.argv[at + 1] : undefined;
  if (at >= 0 && !given) throw new Error("--zip needs a file");
  let bytes;
  if (given) bytes = readFileSync(given);
  else {
    console.log(`Fetching ${URL}`);
    const response = await fetch(URL);
    if (!response.ok) throw new Error(`HTTP ${response.status} for ${URL}`);
    bytes = Buffer.from(await response.arrayBuffer());
  }
  const sha1 = createHash("sha1").update(bytes).digest("hex");
  if (sha1 !== SHA1) throw new Error(`Not the expected card: SHA-1 ${sha1}, expected ${SHA1}`);

  const work = mkdtempSync(join(tmpdir(), "mbc2-sd-"));
  try {
    const zip = join(work, "sd.zip");
    writeFileSync(zip, bytes);
    const wanted = execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" })
      .split(/\r?\n/)
      .filter((name) => /^[A-Z0-9]+\.(dsk|bin|com|dat)$/i.test(name));
    const missing = wanted.filter((name) => !existsSync(join(OUT, name)));
    mkdirSync(OUT, { recursive: true });
    // --- -n: never over a file that is there
    if (missing.length > 0) execFileSync("unzip", ["-q", "-n", zip, ...missing, "-d", OUT]);
    console.log(`${missing.length} file(s) written to ${OUT}, ${wanted.length - missing.length} kept as they were`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
