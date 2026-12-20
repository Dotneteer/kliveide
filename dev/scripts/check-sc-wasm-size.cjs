const { statSync } = require("node:fs");
const { buildScWasm, output } = require("./build-sc-wasm.cjs");

/*
 * The ceiling. The core before the display model, the keypad encoder and the speaker - the whole shared Z80
 * core with the history recorder and the access profile, the memory map and the two latches - measured
 * 160,524 bytes in the speed build. The display model, the keypad encoder and the speaker add little,
 * so 220,000 leaves them room. Re-measure and lower it when the machine is finished.
 */
const DEFAULT_MAX_BYTES = 220_000;

function parseMaxBytes(value = process.env.SC_WASM_MAX_BYTES) {
  if (value == null || value === "") return DEFAULT_MAX_BYTES;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Invalid SC_WASM_MAX_BYTES value '${value}'.`);
  }
  return Math.floor(parsed);
}

function checkScWasmSize({ maxBytes = parseMaxBytes(), build = buildScWasm, artifact = output } = {}) {
  build();
  const actualBytes = statSync(artifact).size;
  const report = { artifact, actualBytes, maxBytes, withinLimit: actualBytes <= maxBytes };
  if (!report.withinLimit) {
    throw new Error(`Southern Cross WASM artifact is ${actualBytes} bytes; maximum allowed is ${maxBytes} bytes.`);
  }
  return report;
}

if (require.main === module) {
  try {
    console.log(JSON.stringify(checkScWasmSize(), null, 2));
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
}

module.exports = { DEFAULT_MAX_BYTES, checkScWasmSize, parseMaxBytes };
