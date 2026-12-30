import { describe, expect, it } from "vitest";
import { M6502Compiler } from "@main/m6502-compiler/M6502Compiler";
import { CbmModelType } from "@main/m6502-compiler/CbmModelTypes";
import { createCompilerRegistry } from "@main/compiler-integration/compiler-registry";
import { languageOf } from "../../src/cli/project";
import type { AppState } from "@common/state/AppState";

/*
 * The IDE's wrapper of the 6502 assembler: the `asm6502.undocumentedInstructions` setting, the model of
 * the running machine, breakpoint lines and its registration.
 */

function compilerWith(state: Partial<AppState>): M6502Compiler {
  const compiler = new M6502Compiler();
  compiler.setAppState(state as AppState);
  return compiler;
}

describe("6502 assembler - the IDE's compiler", () => {
  it("leaves the undocumented instructions off by default", () => {
    expect(compilerWith({}).createOptions().allowUndocumented).toBe(false);
  });

  it("takes the user's setting", () => {
    const state = { userSettings: { asm6502: { undocumentedInstructions: true } } };
    expect(compilerWith(state).createOptions().allowUndocumented).toBe(true);
  });

  it("the project's setting wins over the user's", () => {
    const state = {
      userSettings: { asm6502: { undocumentedInstructions: true } },
      projectSettings: { asm6502: { undocumentedInstructions: false } }
    };
    expect(compilerWith(state).createOptions().allowUndocumented).toBe(false);
  });

  it("an option passed by the build wins over the setting", () => {
    const state = { userSettings: { asm6502: { undocumentedInstructions: true } } };
    expect(compilerWith(state).createOptions({ allowUndocumented: false }).allowUndocumented).toBe(false);
  });

  it("assembles for the C64 by default", () => {
    expect(compilerWith({}).createOptions().currentModel).toBe(CbmModelType.C64);
  });

  it("assembles a source without .model for the running VIC-20", () => {
    const state = { emulatorState: { machineId: "vic20" } } as Partial<AppState>;
    expect(compilerWith(state).createOptions().currentModel).toBe(CbmModelType.Vic20);
  });

  it("allows breakpoints on instruction lines only", async () => {
    const compiler = compilerWith({});
    expect(await compiler.lineCanHaveBreakpoint(" lda #<Message")).toBe(true);
    expect(await compiler.lineCanHaveBreakpoint("Loop: bne Loop")).toBe(true);
    expect(await compiler.lineCanHaveBreakpoint(" .org $c000")).toBe(false);
    expect(await compiler.lineCanHaveBreakpoint("; a comment")).toBe(false);
    expect(await compiler.lineCanHaveBreakpoint(" lda (")).toBe(false);
  });

  it("is registered for .k6502.asm files", () => {
    expect(createCompilerRegistry().getCompiler("k6502-asm")).toBeInstanceOf(M6502Compiler);
    expect(languageOf("/p/main.k6502.asm", {})).toBe("k6502-asm");
    expect(languageOf("/p/main.asm", {})).toBe("kz80-asm");
  });
});
