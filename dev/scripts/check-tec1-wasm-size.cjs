const { statSync } = require("node:fs");
const { buildTec1Wasm, output } = require("./build-tec1-wasm.cjs");

/*
 * The ceiling (`dev/plans/TEC1_PLAN.md` §5.2): the Southern Cross's, whose core is the same size (the shared
 * Z80 with the history recorder and the access profile, two latches, the trainer modules).
 */
const DEFAULT_MAX_BYTES = 220_000;

function parseMaxBytes(value = process.env.TEC1_WASM_MAX_BYTES) {
  if (value == null || value === "") return DEFAULT_MAX_BYTES;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Invalid TEC1_WASM_MAX_BYTES value '${value}'.`);
  }
  return Math.floor(parsed);
}

function checkTec1WasmSize({ maxBytes = parseMaxBytes(), build = buildTec1Wasm, artifact = output } = {}) {
  build();
  const actualBytes = statSync(artifact).size;
  const report = { artifact, actualBytes, maxBytes, withinLimit: actualBytes <= maxBytes };
  if (!report.withinLimit) {
    throw new Error(`TEC-1 WASM artifact is ${actualBytes} bytes; maximum allowed is ${maxBytes} bytes.`);
  }
  return report;
}

if (require.main === module) {
  try {
    console.log(JSON.stringify(checkTec1WasmSize(), null, 2));
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
}

module.exports = { DEFAULT_MAX_BYTES, checkTec1WasmSize, parseMaxBytes };
