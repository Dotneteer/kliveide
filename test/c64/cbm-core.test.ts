import { describe, expect, it } from "vitest";

import { c64WasmRequiredExports } from "@emu/machines/commodore/c64/wasm/C64WasmLoader";
import { cbmCoreExportNames, cbmCoreOf } from "@emu/machines/commodore/cbmCore";

/*
 * The neutral view of a Commodore core's exports (`cbmCore.ts`): what the shared host calls exists in the C64's core
 * and is required by its loader, whatever prefix a core has, and the view follows a replaced exports object (the
 * reverse-debugging journal's wrapper).
 */

const exportOf = (prefix: string, name: string) => `${prefix}${name[0].toUpperCase()}${name.slice(1)}`;

/** A core with every neutral export under `prefix`, each returning its own name through `calls` */
function fakeCore(prefix: string, calls: string[]): object {
  const memory = {};
  const own = cbmCoreExportNames.map((name) => [exportOf(prefix, name), () => calls.push(`${prefix}:${name}`)]);
  return { memory, m6502HistoryClear: () => 0, ...Object.fromEntries(own) };
}

describe("The neutral view of a Commodore core", () => {
  it("names only exports the C64's loader requires", () => {
    const required: readonly string[] = c64WasmRequiredExports;
    expect(cbmCoreExportNames.map((name) => exportOf("c64", name)).filter((name) => !required.includes(name))).toEqual([]);
  });

  it("maps every name to the core's own export, by the core's prefix", () => {
    for (const prefix of ["c64", "vic20"]) {
      const calls: string[] = [];
      const core = cbmCoreOf(fakeCore(prefix, calls));
      for (const name of cbmCoreExportNames) core[name]();
      expect(calls).toEqual(cbmCoreExportNames.map((name) => `${prefix}:${name}`));
    }
  });

  it("is made once per exports object, and a wrapper gets its own", () => {
    const calls: string[] = [];
    const raw = fakeCore("c64", calls) as Record<string, unknown>;
    const wrapped = { ...raw, c64DiskEject: () => calls.push("journaled") };
    expect(cbmCoreOf(raw)).toBe(cbmCoreOf(raw));
    cbmCoreOf(wrapped).diskEject();
    cbmCoreOf(raw).diskEject();
    expect(calls).toEqual(["journaled", "c64:diskEject"]);
  });

  it("refuses another machine's exports", () => {
    expect(() => cbmCoreOf({ memory: {}, sp48Reset: () => 0 })).toThrow(/not a Commodore core/);
  });
});
