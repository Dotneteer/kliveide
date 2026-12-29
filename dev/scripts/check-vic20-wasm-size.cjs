const { statSync } = require("node:fs");
const { buildVic20Wasm, output } = require("./build-vic20-wasm.cjs");

/*
 * The ceiling: the core skeleton's size (`dev/plans/commodore/VIC20.md` step 9c, 132,030 bytes, drive 8 included) plus
 * 20 %. A step that adds a part (sound, the Datasette, cartridges) raises it with the measured size and a reason.
 */
const DEFAULT_MAX_BYTES = 158_000;

function parseMaxBytes(value = process.env.VIC20_WASM_MAX_BYTES) {
  if (value == null || value === "") return DEFAULT_MAX_BYTES;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Invalid VIC20_WASM_MAX_BYTES value '${value}'.`);
  }
  return Math.floor(parsed);
}

function checkVic20WasmSize({ maxBytes = parseMaxBytes(), build = buildVic20Wasm, artifact = output } = {}) {
  build();
  const actualBytes = statSync(artifact).size;
  const report = { artifact, actualBytes, maxBytes, withinLimit: actualBytes <= maxBytes };
  if (!report.withinLimit) {
    throw new Error(`VIC-20 WASM artifact is ${actualBytes} bytes; maximum allowed is ${maxBytes} bytes.`);
  }
  return report;
}

if (require.main === module) {
  try {
    console.log(JSON.stringify(checkVic20WasmSize(), null, 2));
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
}

module.exports = { DEFAULT_MAX_BYTES, checkVic20WasmSize, parseMaxBytes };
