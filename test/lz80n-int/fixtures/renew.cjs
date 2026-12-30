/*
 * Renews the recorded lz80nc output (README.md): LZ80NC=<path of lz80nc> node test/lz80n-int/fixtures/renew.cjs
 */
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");

const HERE = __dirname;
const LZ80NC = process.env.LZ80NC;
if (!LZ80NC || !fs.existsSync(LZ80NC)) throw new Error("Set LZ80NC to the path of lz80nc.");
const out = fs.mkdtempSync(path.join(os.tmpdir(), "klive-lz80n-fixtures-"));

// --- [recorded name, source, options]
const PROGRAMS = [
  ["hello", "hello", ["--debug"]],
  ["debug", "debug", ["-O0", "--debug"]],
  ["banked", "debug", ["-O0", "--bank-all", "--debug"]],
  ["optimized", "debug", ["--debug"]],
  ["names", "names", ["--debug"]],
  ["asm", "asm", ["--debug"]]
];
for (const [name, source, options] of PROGRAMS) {
  const nex = path.join(out, `${name}.nex`);
  const run = spawnSync(LZ80NC, [path.join(HERE, `${source}.lz80n`), "-o", nex, ...options], { encoding: "utf8" });
  if (run.status === 0) {
    fs.writeFileSync(path.join(HERE, `${name}.nex.gz`), zlib.gzipSync(fs.readFileSync(nex), { level: 9 }));
    const dbg = fs.readFileSync(path.join(out, `${name}.dbg.json`), "utf8");
    fs.writeFileSync(path.join(HERE, `${name}.dbg.json`), dbg.replaceAll(HERE, "@SRC@"));
  } else {
    fs.writeFileSync(path.join(HERE, `${name}.stderr`), run.stderr.replaceAll(HERE, "@SRC@").replaceAll(out, "@OUT@"));
  }
  console.log(`${name}: exit code ${run.status}`);
}
fs.rmSync(out, { recursive: true, force: true });
