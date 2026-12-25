const { statSync } = require("node:fs");
const { buildRc2014Wasm, output } = require("./build-rc2014-wasm.cjs");

/*
 * The ceiling: the first build plus 20 % (plan §5.2). Raise it with the milestone that needs it: (h) brought the 16C550s, the
 * clock, the flash and the YM2149 (298,745 bytes)
 */
const DEFAULT_MAX_BYTES = 312_000;

function parseMaxBytes(value = process.env.RC2014_WASM_MAX_BYTES) {
  if (value == null || value === "") return DEFAULT_MAX_BYTES;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Invalid RC2014_WASM_MAX_BYTES value '${value}'.`);
  }
  return Math.floor(parsed);
}

function checkRc2014WasmSize({ maxBytes = parseMaxBytes(), build = buildRc2014Wasm, artifact = output } = {}) {
  build();
  const actualBytes = statSync(artifact).size;
  const report = { artifact, actualBytes, maxBytes, withinLimit: actualBytes <= maxBytes };
  if (!report.withinLimit) {
    throw new Error(`RC2014 WASM artifact is ${actualBytes} bytes; maximum allowed is ${maxBytes} bytes.`);
  }
  return report;
}

if (require.main === module) {
  try {
    console.log(JSON.stringify(checkRc2014WasmSize(), null, 2));
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
}

module.exports = { DEFAULT_MAX_BYTES, checkRc2014WasmSize, parseMaxBytes };
