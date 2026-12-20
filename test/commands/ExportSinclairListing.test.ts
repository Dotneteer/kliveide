import { describe, expect, it, vi } from "vitest";

/*
 * `expc` (typed, or issued by the Export dialog) compiles first, then exports. A Sinclair BASIC
 * listing compiles to a program image with no code segments, so the "is it injectable?" guard
 * must let it through to the BASIC export path instead of failing with "not injectable".
 */
const compiled = vi.hoisted(() => ({
  result: {
    errors: [],
    basicProgram: { model: 48, name: "invaders", bytes: [0, 10, 2, 0, 0xfb, 0x0d], autostart: 10, lineCount: 1 }
  } as any
}));

vi.mock("@renderer/appIde/utils/compile-code", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  compileCode: vi.fn(async () => ({ result: compiled.result }))
}));

import { ExportCodeCommand } from "@renderer/appIde/commands/KliveCompilerCommands";
import { MDR_FULL_SIZE, mdrShape } from "@emu/machines/microdrive/mdrImage";

function contextWith() {
  const saved: { file: string; data: Uint8Array }[] = [];
  const context = {
    store: { getState: () => ({ emulatorState: { machineId: "sp48" } }), dispatch: vi.fn() },
    mainApi: {
      saveBinaryFile: vi.fn(async (file: string, data: Uint8Array) => {
        saved.push({ file, data });
        return file;
      })
    },
    output: { color: vi.fn(), resetStyle: vi.fn(), writeLine: vi.fn(), write: vi.fn() }
  };
  return { context: context as any, saved };
}

describe("expc with a Sinclair BASIC listing", () => {
  it("exports the program as a tape instead of refusing it as not injectable", async () => {
    const { context, saved } = contextWith();
    const result = await new ExportCodeCommand().execute(context, { filename: "invaders.tap" });
    expect(result.success).toBe(true);
    expect(saved).toHaveLength(1);
    expect(saved[0].file).toBe("invaders.tap");
    // --- A TAP header block (19 bytes, flag 0, type 0 = Program) comes first
    expect(Array.from(saved[0].data.subarray(0, 4))).toEqual([19, 0, 0x00, 0x00]);
  });

  // --- Issue #1769: `expc invaders.mdr` wrote a 219-byte tape that the cartridge slot refused
  it("takes the format from the file's extension when -f is not given", async () => {
    const { context, saved } = contextWith();
    const result = await new ExportCodeCommand().execute(context, { filename: "invaders.mdr" });
    expect(result.success).toBe(true);
    expect(saved[0].data.length).toBe(MDR_FULL_SIZE);
    expect(() => mdrShape(saved[0].data)).not.toThrow();
  });

  it("lets -f win over the extension", async () => {
    const { context, saved } = contextWith();
    await new ExportCodeCommand().execute(context, { filename: "invaders.mdr", "-f": "tap" });
    expect(Array.from(saved[0].data.subarray(0, 4))).toEqual([19, 0, 0x00, 0x00]);
  });

  it("still writes a tape for an extension that names no format", async () => {
    const { context, saved } = contextWith();
    await new ExportCodeCommand().execute(context, { filename: "invaders.bin" });
    expect(Array.from(saved[0].data.subarray(0, 4))).toEqual([19, 0, 0x00, 0x00]);
  });
});
