import type { IKliveCompiler } from "@abstractions/CompilerInfo";
import { Pasta80Compiler } from "@main/pasta80-integration/Pasta80Compiler";
import { SjasmPCompiler } from "@main/sjasmp-integration/SjasmPCompiler";
import { Z80Compiler } from "@main/z80-compiler/Z80Compiler";
import { M6502Compiler } from "@main/m6502-compiler/M6502Compiler";
import { Ca65Compiler } from "@main/ca65-integration/Ca65Compiler";
import { ZxBasicDispatcher } from "@main/zxb-integration/ZxBasicDispatcher";
import { Z88dkCompiler } from "@main/z88dk-integration/Z88dkCompiler";
import { Lz80nCompiler } from "@main/lz80n-integration/Lz80nCompiler";
import { SinclairBasicCompiler } from "@main/sinclair-basic/SinclairBasicCompiler";

class CompilerRegistry {
  private _compilerRegistry: Record<string, IKliveCompiler> = {};

  /**
   * Registers the specified compiler
   * @param compiler Compiler to register
   */
  registerCompiler(compiler: IKliveCompiler): void {
    this._compilerRegistry[compiler.language] = compiler;
  }

  /**
   * Gets the specified Klive compiler
   * @param id Compiler ID
   */
  getCompiler(id: string): IKliveCompiler | undefined {
    return this._compilerRegistry[id];
  }
}

export function createCompilerRegistry(): CompilerRegistry {
  const registry = new CompilerRegistry();
  registry.registerCompiler(new Z80Compiler());
  registry.registerCompiler(new M6502Compiler());
  registry.registerCompiler(new Ca65Compiler());
  registry.registerCompiler(new ZxBasicDispatcher());
  registry.registerCompiler(new SjasmPCompiler());
  registry.registerCompiler(new Pasta80Compiler());
  registry.registerCompiler(new Z88dkCompiler());
  registry.registerCompiler(new Lz80nCompiler());
  registry.registerCompiler(new SinclairBasicCompiler());
  return registry;
}
