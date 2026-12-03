/*
 * Builds the bare read and write logic - `test/harness/gcr/gcr-bare.c`, one `gcr-disk.c` - as
 * `src/emu/machines/commodore/common/wasm/dist/gcr-bare.wasm` (`dev/plans/commodore/DRIVE_1541.md` §4.2, steps 6d-6e).
 *
 * Test-only: the read logic's own tests run it; nothing ships it. Rebuilt only when a source is newer than the artifact.
 */
const { existsSync, mkdirSync, statSync } = require("node:fs");
const { dirname, resolve } = require("node:path");
const { spawnSync } = require("node:child_process");
const { acquireWasmBuildLock } = require("./wasm-build-lock.cjs");
const { REPO_ROOT } = require("./repo-root.cjs");

const source = resolve(REPO_ROOT, "test/harness/gcr/gcr-bare.c");
const sources = [source, resolve(REPO_ROOT, "src/emu/machines/commodore/common/wasm/gcr-disk.c")];
const output = resolve(REPO_ROOT, "src/emu/machines/commodore/common/wasm/dist/gcr-bare.wasm");

const EXPORTS = [
  "gcrBareTrackPtr", "gcrBareSetTrackBits", "gcrBareInsert", "gcrBarePowerOn", "gcrBareSetPortB", "gcrBareSetWriteMode",
  "gcrBareSetWriteData", "gcrBareRun", "gcrBareSync", "gcrBareFlush", "gcrBareAdvance", "gcrBareField",
  "gcrBareFieldCount", "gcrBareTrackBits", "gcrBareTrackDirty", "gcrBareTrackHash", "gcrBareLazyTrackPtr"
];

function isCurrent() {
  if (!existsSync(output)) return false;
  const built = statSync(output).mtimeMs;
  return sources.every((file) => statSync(file).mtimeMs <= built);
}

function buildGcrBareWasm({ compiler = process.env.C64_WASM_CC || "clang", force = false } = {}) {
  if (!force && isCurrent()) return { output, built: false };
  mkdirSync(dirname(output), { recursive: true });
  const release = acquireWasmBuildLock(`${output}.lock`, "gcr-bare.wasm");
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
    if (result.status !== 0) throw new Error(`The bare read logic failed to compile (${result.status}).`);
    return { output, built: true };
  } finally {
    release();
  }
}

module.exports = { buildGcrBareWasm, output };

if (require.main === module) console.log(`Built ${buildGcrBareWasm({ force: true }).output}`);
