import type { IKliveCompiler, KliveCompilerOutput } from "@abstractions/CompilerInfo";
import { MI_C64, MI_VIC20 } from "@common/machines/constants";
import { SETTING_ASM6502_UNDOCUMENTED } from "@common/settings/setting-const";
import { AppState } from "@common/state/AppState";
import { createSettingsReader } from "@common/utils/SettingsReader";
import { InputStream } from "@main/compiler-common/input-stream";
import { CbmModelType } from "./CbmModelTypes";
import { M6502AsmParser } from "./m6502-asm-parser";
import { M6502Assembler, M6502AssemblerOptions } from "./m6502-assembler";
import { M6502TokenStream } from "./m6502-token-stream";

/** The IDE's language ID of Klive 6502 assembly (`.k6502.asm` files) */
export const K6502_ASM_LANGUAGE = "k6502-asm";

/**
 * Wraps the built-in Klive 6502 assembler for the IDE's build (`dev/plans/commodore/IDE_INTEGRATION.md`
 * §3). The `asm6502.undocumentedInstructions` setting (the project's value, else the user's) turns the
 * undocumented instructions on.
 */
export class M6502Compiler implements IKliveCompiler {
  private _state: AppState;

  readonly id = "M6502Compiler";
  readonly language = K6502_ASM_LANGUAGE;
  readonly providesKliveOutput = true;

  async compileFile(filename: string, options?: Record<string, any>): Promise<KliveCompilerOutput> {
    const output = await new M6502Assembler().compileFile(filename, this.createOptions(options));
    return output as unknown as KliveCompilerOutput;
  }

  /**
   * The assembler's options: the ones passed, the setting, and the running machine's model for a source
   * with no `.model`
   * @param options Options the build passes, if any
   */
  createOptions(options?: Record<string, any>): M6502AssemblerOptions {
    const result = Object.assign(new M6502AssemblerOptions(), options ?? {});
    if (options?.allowUndocumented === undefined) {
      result.allowUndocumented = createSettingsReader(this._state).readBooleanSetting(SETTING_ASM6502_UNDOCUMENTED);
    }
    const machineId = this._state?.emulatorState?.machineId;
    if (options?.currentModel === undefined && (machineId === MI_C64 || machineId === MI_VIC20)) {
      result.currentModel = machineId === MI_VIC20 ? CbmModelType.Vic20 : CbmModelType.C64;
    }
    return result;
  }

  /**
   * Breakpoints go on instruction lines only
   * @param line The line content to check
   */
  async lineCanHaveBreakpoint(line: string): Promise<boolean> {
    const parser = new M6502AsmParser(new M6502TokenStream(new InputStream(line)));
    const parsed = await parser.parseProgram();
    if (parser.errors.length > 0 || parsed.assemblyLines.length === 0) {
      return false;
    }
    return parsed.assemblyLines[0].type === "M6502Instruction";
  }

  get state(): AppState {
    return this._state;
  }

  setAppState(state: AppState): void {
    this._state = state;
  }
}
