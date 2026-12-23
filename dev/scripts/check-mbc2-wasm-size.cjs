const { statSync } = require("node:fs");
const { buildMbc2Wasm, output } = require("./build-mbc2-wasm.cjs");

/* The ceiling: the first build plus 20 % (plan §5.2). Raise it with the milestone that needs it */
const DEFAULT_MAX_BYTES = 210_000;

function parseMaxBytes(value = process.env.MBC2_WASM_MAX_BYTES) {
  if (value == null || value === "") return DEFAULT_MAX_BYTES;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Invalid MBC2_WASM_MAX_BYTES value '${value}'.`);
  }
  return Math.floor(parsed);
}

function checkMbc2WasmSize({ maxBytes = parseMaxBytes(), build = buildMbc2Wasm, artifact = output } = {}) {
  build();
  const actualBytes = statSync(artifact).size;
  const report = { artifact, actualBytes, maxBytes, withinLimit: actualBytes <= maxBytes };
  if (!report.withinLimit) {
    throw new Error(`Z80-MBC2 WASM artifact is ${actualBytes} bytes; maximum allowed is ${maxBytes} bytes.`);
  }
  return report;
}

if (require.main === module) {
  try {
    console.log(JSON.stringify(checkMbc2WasmSize(), null, 2));
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
}

module.exports = { DEFAULT_MAX_BYTES, checkMbc2WasmSize, parseMaxBytes };
