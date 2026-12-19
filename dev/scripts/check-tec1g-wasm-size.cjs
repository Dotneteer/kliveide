const { statSync } = require("node:fs");
const { buildTec1gWasm, output } = require("./build-tec1g-wasm.cjs");

/*
 * The ceiling (`dev/plans/TEC1G_PLAN.md` §5.2): the first build (milestone a, 184,652 bytes) plus 20 %, as the plan
 * says. A milestone that adds a part (the LCD, the matrix, serial) raises it with the measured size and a reason.
 */
const DEFAULT_MAX_BYTES = 222_000;

function parseMaxBytes(value = process.env.TEC1G_WASM_MAX_BYTES) {
  if (value == null || value === "") return DEFAULT_MAX_BYTES;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Invalid TEC1G_WASM_MAX_BYTES value '${value}'.`);
  }
  return Math.floor(parsed);
}

function checkTec1gWasmSize({ maxBytes = parseMaxBytes(), build = buildTec1gWasm, artifact = output } = {}) {
  build();
  const actualBytes = statSync(artifact).size;
  const report = { artifact, actualBytes, maxBytes, withinLimit: actualBytes <= maxBytes };
  if (!report.withinLimit) {
    throw new Error(`TEC-1G WASM artifact is ${actualBytes} bytes; maximum allowed is ${maxBytes} bytes.`);
  }
  return report;
}

if (require.main === module) {
  try {
    console.log(JSON.stringify(checkTec1gWasmSize(), null, 2));
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
}

module.exports = { DEFAULT_MAX_BYTES, checkTec1gWasmSize, parseMaxBytes };
