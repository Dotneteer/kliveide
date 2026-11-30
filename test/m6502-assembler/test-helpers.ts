import { expect } from "vitest";
import { M6502Assembler, M6502AssemblerOptions } from "@main/m6502-compiler/m6502-assembler";

/** Assembles `source` for the 6502 */
export async function assemble6502(source: string, undocumented = false) {
  const options = new M6502AssemblerOptions();
  options.allowUndocumented = undocumented;
  return await new M6502Assembler().compile(source, options);
}

/** Assembles `source` and returns the first segment's bytes, expecting no error or warning */
export async function bytes6502(source: string, undocumented = false): Promise<number[]> {
  const output = await assemble6502(source, undocumented);
  expect(output.errors.map((e) => `${e.errorCode} ${e.message}`)).toEqual([]);
  return output.segments.length === 0 ? [] : Array.from(output.segments[0].emittedCode);
}

/** Assembles `source` and returns the codes of its errors and warnings */
export async function codes6502(source: string, undocumented = false): Promise<string[]> {
  const output = await assemble6502(source, undocumented);
  return output.errors.map((e) => e.errorCode);
}
