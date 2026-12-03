/*
 * Builds the bare VIA - `test/harness/via/via-bare.c`, one `via6522.c` - as
 * `src/emu/machines/commodore/common/wasm/dist/via-bare.wasm` (`dev/plans/commodore/DRIVE_1541.md` §3, step 6b).
 *
 * Test-only: the VIA's own tests run it; nothing ships it. Rebuilt only when a source is newer than the artifact.
 */
const { existsSync, mkdirSync, statSync } = require("node:fs");
const { dirname, resolve } = require("node:path");
const { spawnSync } = require("node:child_process");
const { acquireWasmBuildLock } = require("./wasm-build-lock.cjs");
const { REPO_ROOT } = require("./repo-root.cjs");

const source = resolve(REPO_ROOT, "test/harness/via/via-bare.c");
const sources = [source, resolve(REPO_ROOT, "src/emu/machines/commodore/common/wasm/via6522.c")];
const output = resolve(REPO_ROOT, "src/emu/machines/commodore/common/wasm/dist/via-bare.wasm");

const EXPORTS = [
  "viaBarePowerOn", "viaBareReset", "viaBareRead", "viaBareWrite", "viaBareTick",
  "viaBareSetPortA", "viaBareSetPortB", "viaBareSetCa1", "viaBareSetCa2", "viaBareSetCb1", "viaBareSetCb2",
  "viaBarePinsA", "viaBarePinsB", "viaBareCa2", "viaBareCb1", "viaBareCb2", "viaBareIrq",
  "viaBareIfr", "viaBareT1", "viaBareT2", "viaBareSr"
];

function isCurrent() {
  if (!existsSync(output)) return false;
  const built = statSync(output).mtimeMs;
  return sources.every((file) => statSync(file).mtimeMs <= built);
}

function buildViaBareWasm({ compiler = process.env.C64_WASM_CC || "clang", force = false } = {}) {
  if (!force && isCurrent()) return { output, built: false };
  mkdirSync(dirname(output), { recursive: true });
  const release = acquireWasmBuildLock(`${output}.lock`, "via-bare.wasm");
  try {
    if (!force && isCurrent()) return { output, built: false };
    const args = [
      "--target=wasm32", "-std=c11", "-O2", "-ffreestanding", "-fno-builtin", "-nostdlib", "-Wall",
      "-Wl,--no-entry", "-Wl,--export-memory",
      ...EXPORTS.map((name) => `-Wl,--export=${name}`),
      source, "-o", output
    ];
    const result = spawnSync(compiler, args, { cwd: REPO_ROOT, stdio: "inherit" });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`The bare VIA failed to compile (${result.status}).`);
    return { output, built: true };
  } finally {
    release();
  }
}

module.exports = { buildViaBareWasm, output };

if (require.main === module) console.log(`Built ${buildViaBareWasm({ force: true }).output}`);
