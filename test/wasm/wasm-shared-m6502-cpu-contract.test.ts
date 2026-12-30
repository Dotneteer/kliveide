import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { c64WasmRequiredExports } from "@emu/machines/commodore/c64/wasm/C64WasmLoader";
import { vic20WasmRequiredExports } from "@emu/machines/commodore/vic20/wasm/Vic20WasmLoader";
import { CONDITION_CORE_EXPORTS } from "@emu/machines/conditionStore";

/*
 * The 6502 twin of `wasm-shared-z80-cpu-contract.test.ts` (CPU_NEUTRAL_DEBUGGING.md §5): every 6502 machine
 * core is built around the shared CPU (`src/emu/m6502/wasm/m6502.c`), exports its registers and the debugger's
 * state under its prefix (`m6502-cpu-exports.c`), runs the shared in-core debug loop and condition evaluator,
 * and its loader requires all of it, so the IDE's debugger (Phase 7a) finds what it drives.
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { m6502CpuExports } = require("../../dev/scripts/m6502-cpu-exports.cjs");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { debugLoopExports } = require("../../dev/scripts/z80-cpu-exports.cjs");

const ROOT = join(__dirname, "../..");

type M6502Machine = {
  id: string;
  prefix: string;
  source: string;
  buildScript: string;
  required: readonly string[];
};

const MACHINES: M6502Machine[] = [
  {
    id: "c64",
    prefix: "c64",
    source: "src/emu/machines/commodore/c64/wasm/c64/c64.c",
    buildScript: "../../dev/scripts/build-c64-wasm.cjs",
    required: c64WasmRequiredExports
  },
  {
    id: "vic20",
    prefix: "vic20",
    source: "src/emu/machines/commodore/vic20/wasm/vic20/vic20.c",
    buildScript: "../../dev/scripts/build-vic20-wasm.cjs",
    required: vic20WasmRequiredExports
  }
];

describe("WASM machines: shared 6502 CPU contract", () => {
  for (const machine of MACHINES) {
    it(machine.id, () => {
      const source = readFileSync(join(ROOT, machine.source), "utf8");
      expect(source).toMatch(/#include "(\.\.\/)+m6502\/wasm\/m6502\.c"/);
      expect(source).toContain("m6502/wasm/m6502-cpu-exports.c");
      expect(source).toContain("z80/wasm/z80-debug-loop.c");
      expect(source).toContain("m6502/wasm/m6502-condition.h");
      expect(source).toContain("z80/wasm/z80-condition.c");

      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { EXPORTS } = require(machine.buildScript) as { EXPORTS: string[] };
      const debuggerExports: string[] = [
        ...m6502CpuExports(machine.prefix, { accessLog: true }),
        ...debugLoopExports(machine.prefix),
        ...CONDITION_CORE_EXPORTS,
        `${machine.prefix}ExecuteInstruction`,
        `${machine.prefix}SetCapture`
      ];
      for (const name of debuggerExports) {
        expect(EXPORTS, `${name} in the build's allow-list`).toContain(name);
        expect(machine.required, `${name} in the loader's required exports`).toContain(name);
      }
    });
  }
});
