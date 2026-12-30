import { ExpressionValueType } from "@abstractions/CompilerInfo";
import { FixupType, IExpressionValue } from "@main/compiler-common/abstractions";
import { AssemblerOptions } from "@main/compiler-common/assembler-in-out";
import { CommonAsmParser } from "@main/compiler-common/common-asm-parser";
import { CommonAssembler } from "@main/compiler-common/common-assembler";
import { CommonTokenStream } from "@main/compiler-common/common-token-stream";
import { FixupEntry } from "@main/compiler-common/fixups";
import { InputStream } from "@main/compiler-common/input-stream";
import { AssemblyLine, Expression, Operand } from "@main/compiler-common/tree-nodes";
import { cbmBasicStub } from "@common/commodore/basicProgram";
import { cbmDefaultStartAddress, CbmModelType, CbmModelTypes, findCbmModelTypeByName } from "./CbmModelTypes";
import { M6502AsmParser } from "./m6502-asm-parser";
import { evalM6502Function } from "./m6502-functions";
import { findM6502Opcode, hasM6502Mode, isBranchMnemonic, M6502Mode } from "./m6502-opcodes";
import { M6502TokenStream, M6502TokenType } from "./m6502-token-stream";
import { M6502Instruction, M6502Node, M6502OperandType } from "./m6502-tree-nodes";

/**
 * The options of the Klive 6502 assembler: the core's, and whether the undocumented opcodes are accepted
 */
export class M6502AssemblerOptions extends AssemblerOptions {
  /**
   * Accept the NMOS 6502's undocumented instructions (`lax`, `sax`, `slo`, `nop #n`...). Off, they are
   * errors (M1005). The IDE takes it from the `asm6502.undocumentedInstructions` setting.
   */
  allowUndocumented = false;

  /** A source with no `.model` is assembled for the C64 */
  currentModel: number = CbmModelType.C64;
}

/**
 * The relative distance of a branch at `instructionAddress` (two bytes long) to `target`, in the 64K
 * address space (so a branch across $FFFF/$0000 works)
 */
export function m6502BranchDistance(target: number, instructionAddress: number): number {
  const dist = (target - (instructionAddress + 2)) & 0xffff;
  return dist >= 0x8000 ? dist - 0x10000 : dist;
}

/**
 * The Klive 6502 assembler (`dev/plans/commodore/IDE_INTEGRATION.md` §3, decision D10): the CPU-neutral
 * core (`src/main/compiler-common/`) with the NMOS 6502's instructions and the Commodore models.
 *
 * Addressing modes follow the operand's form and value: an address the assembler knows to be $00-$FF
 * when it reaches the line uses the zero-page mode if the instruction has one, any other (a larger
 * value or a symbol defined later) the absolute mode. `z:` and `a:` in front of the address force the
 * size (`lda a:$12`, `sta z:ptr`).
 */
export class M6502Assembler extends CommonAssembler<M6502Node, M6502TokenType> {
  protected createTokenStream(is: InputStream): CommonTokenStream<M6502TokenType> {
    return new M6502TokenStream(is);
  }

  protected createAsmParser(
    ts: CommonTokenStream<M6502TokenType>,
    fileIndex: number,
    macroEmitPhase?: boolean
  ): CommonAsmParser<M6502Node, M6502TokenType> {
    return new M6502AsmParser(ts, fileIndex, macroEmitPhase);
  }

  // ==========================================================================
  // Models

  protected validateModelType(modelType: string): boolean {
    return findCbmModelTypeByName(modelType) !== undefined;
  }

  protected getModelNameById(modelId: number): string {
    // --- An options object made for another CPU names no Commodore model: the C64 is the default
    return CbmModelTypes[modelId] ?? CbmModelTypes[CbmModelType.C64];
  }

  protected getModelIdByName(modelName: string): number | undefined {
    return findCbmModelTypeByName(modelName);
  }

  protected getModelNames(): string[] {
    return Object.values(CbmModelTypes);
  }

  protected getDefaultStartAddress(): number {
    return cbmDefaultStartAddress(this._output.modelType ?? this._options?.currentModel);
  }

  /** Whether the undocumented instructions are accepted */
  private get allowUndocumented(): boolean {
    return !!(this._options as M6502AssemblerOptions | undefined)?.allowUndocumented;
  }

  // ==========================================================================
  // The Commodore machines' pragmas

  /**
   * `.basicstart`: the BASIC stub `10 SYS <entry>` at the current address, its entry the byte after it, so a
   * PRG loaded and RUN starts the code that follows (`cbmBasicStub`, C64_SYSTEM.md §9.4); Run types `RUN`
   * for code that starts with it where the machine's BASIC starts (`@common/commodore/basicProgram.ts`)
   */
  protected applyCpuPragma(pragma: AssemblyLine<M6502Node>, _label: string | null, emitAction?: (b: number) => void): void {
    if ((pragma as unknown as { type: string }).type !== "BasicStartPragma") return;
    const stub = cbmBasicStub(this.getCurrentAssemblyAddress() & 0xffff);
    for (const byte of stub) {
      if (emitAction) emitAction.call(this, byte);
      else this.emitByte(byte);
    }
  }

  protected isCpuByteEmittingPragma(asmLine: AssemblyLine<M6502Node>): boolean {
    return (asmLine as unknown as { type: string }).type === "BasicStartPragma";
  }

  // ==========================================================================
  // Functions

  /** `petscii()` and `scrcode()` (`m6502-functions.ts`) */
  evalCpuFunction(name: string, args: IExpressionValue[]): IExpressionValue | undefined {
    return evalM6502Function(name, args);
  }

  // ==========================================================================
  // Macros

  /** `#n` as a macro argument keeps its `#` */
  protected operandToMacroArgument(
    operand: Operand<M6502Node, M6502TokenType>
  ): IExpressionValue | null | undefined {
    if (operand.operandType !== M6502OperandType.Immediate) return undefined;
    const value = this.evaluateExprImmediate(operand.expr);
    return value.isValid ? ({ ...value, asString: () => `#${value.asString()}` } as IExpressionValue) : null;
  }

  // ==========================================================================
  // Instructions

  protected emitAssemblyOperationCode(opLine: AssemblyLine<M6502Node>): void {
    const instr = opLine as unknown as M6502Instruction;
    if (instr.type !== "M6502Instruction") return;
    const mode = this.selectMode(instr);
    if (!mode) {
      this.reportAssemblyError("M1004", opLine, null, instr.sourceMnemonic);
      return;
    }
    const info = findM6502Opcode(instr.mnemonic, mode);
    if (info.undocumented && !this.allowUndocumented) {
      this.reportAssemblyError("M1005", opLine, null, instr.sourceMnemonic);
      return;
    }

    switch (mode) {
      case "imp":
      case "acc":
        this.emitByte(info.opcode);
        return;
      case "rel":
        this.emitBranch(instr, info.opcode);
        return;
      case "imm":
        this.emitByte(info.opcode);
        this.emitNumericExpr(instr, instr.expr, FixupType.Bit8);
        return;
      case "zp":
      case "zpx":
      case "zpy":
      case "izx":
      case "izy":
        this.emitByte(info.opcode);
        this.emitZeroPageAddress(instr, instr.expr);
        return;
      case "ind":
        this.checkIndirectJump(instr);
        this.emitByte(info.opcode);
        this.emitNumericExpr(instr, instr.expr, FixupType.Bit16);
        return;
      default:
        this.emitByte(info.opcode);
        this.emitNumericExpr(instr, instr.expr, FixupType.Bit16);
    }
  }

  /**
   * The addressing mode of an instruction, or undefined if the mnemonic has none for the operand
   * @param instr Instruction line
   */
  private selectMode(instr: M6502Instruction): M6502Mode | undefined {
    const { mnemonic } = instr;
    const ifHas = (mode: M6502Mode) => (hasM6502Mode(mnemonic, mode) ? mode : undefined);
    switch (instr.form) {
      case "none":
        return ifHas("imp") ?? ifHas("acc");
      case "acc":
        return ifHas("acc");
      case "imm":
        return ifHas("imm");
      case "indirectX":
        return ifHas("izx");
      case "indirectY":
        return ifHas("izy");
      case "indirect":
        return ifHas("ind");
      case "direct":
        if (isBranchMnemonic(mnemonic)) {
          return instr.forceSize ? undefined : "rel";
        }
        return this.selectAddressSize(instr, "zp", "abs");
      case "directX":
        return this.selectAddressSize(instr, "zpx", "abx");
      case "directY":
        return this.selectAddressSize(instr, "zpy", "aby");
    }
  }

  /**
   * Chooses between a zero-page mode and its absolute pair: the source's `z:`/`a:` first, then the one
   * mode the instruction has, then zero page for an address known to be $00-$FF
   * @param instr Instruction line
   * @param zpMode The zero-page mode
   * @param absMode The absolute mode
   */
  private selectAddressSize(instr: M6502Instruction, zpMode: M6502Mode, absMode: M6502Mode): M6502Mode | undefined {
    const zp = hasM6502Mode(instr.mnemonic, zpMode);
    const abs = hasM6502Mode(instr.mnemonic, absMode);
    if (instr.forceSize === "zp") return zp ? zpMode : undefined;
    if (instr.forceSize === "abs") return abs ? absMode : undefined;
    if (!zp) return abs ? absMode : undefined;
    if (!abs) return zpMode;
    const value = this.evaluateExpr(instr.expr);
    const fitsZeroPage =
      value.isValid &&
      value.type !== ExpressionValueType.String &&
      value.asLong() >= 0 &&
      value.asLong() <= 0xff;
    return fitsZeroPage ? zpMode : absMode;
  }

  /**
   * Emits a zero-page address byte; a symbol defined later gets a fixup that checks the range
   * @param instr Instruction line
   * @param expr Address expression
   */
  private emitZeroPageAddress(instr: M6502Instruction, expr: Expression<M6502Node, M6502TokenType>): void {
    const opLine = instr as unknown as AssemblyLine<M6502Node>;
    const value = this.evaluateExpr(expr);
    if (value.isNonEvaluated) {
      this.recordFixup(opLine, FixupType.ZeroPage, expr);
      this.emitByte(0);
      return;
    }
    if (!value.isValid) {
      // --- The evaluation error is already reported
      this.emitByte(0);
      return;
    }
    if (value.type === ExpressionValueType.String) {
      this.reportAssemblyError("Z0603", opLine);
      this.emitByte(0);
      return;
    }
    const address = value.asLong();
    if (address < 0 || address > 0xff) {
      this.reportAssemblyError("M1006", opLine, null, formatAddress(address));
    }
    this.emitByte(address & 0xff);
  }

  /**
   * Emits a relative branch; a target defined later gets the relative-jump fixup
   * @param instr Instruction line
   * @param opcode The branch's opcode
   */
  private emitBranch(instr: M6502Instruction, opcode: number): void {
    const opLine = instr as unknown as AssemblyLine<M6502Node>;
    // --- The fixup is recorded before the opcode, so the segment must exist already
    this.ensureCodeSegment();
    const value = this.evaluateExpr(instr.expr);
    let dist = 0;
    if (value.isNonEvaluated) {
      this.recordFixup(opLine, FixupType.Jr, instr.expr);
    } else if (!value.isValid) {
      // --- The evaluation error is already reported
      return;
    } else if (value.type === ExpressionValueType.String) {
      this.reportAssemblyError("Z0603", opLine);
      return;
    } else {
      dist = m6502BranchDistance(value.asLong(), this.getCurrentAssemblyAddress());
      if (dist < -128 || dist > 127) {
        this.reportAssemblyError("Z0403", opLine, null, dist);
        return;
      }
    }
    this.emitByte(opcode);
    this.emitByte(dist & 0xff);
  }

  /**
   * Warns about `jmp ($xxFF)`: the NMOS 6502 reads the target's high byte from $xx00, not from the
   * next page
   * @param instr The `jmp (addr)` line
   */
  private checkIndirectJump(instr: M6502Instruction): void {
    const value = this.evaluateExpr(instr.expr);
    if (!value.isValid || value.type === ExpressionValueType.String) return;
    const address = value.asLong() & 0xffff;
    if ((address & 0xff) === 0xff) {
      this.reportAssemblyWarning(
        "M1007",
        instr as unknown as AssemblyLine<M6502Node>,
        null,
        formatAddress(address),
        formatAddress(address & 0xff00)
      );
    }
  }

  /**
   * Resolves the 6502's own fixups: the relative branch and the zero-page address
   * @param fixup The fixup
   * @param value The evaluated value of its expression
   */
  protected resolveCpuFixup(fixup: FixupEntry<M6502Node, M6502TokenType>, value: IExpressionValue): boolean {
    const segment = this._output.segments[fixup.segmentIndex];
    const emittedCode = segment.emittedCode;
    switch (fixup.type) {
      case FixupType.Jr: {
        // --- The address of the branch, with the `.disp` displacement when it applies
        const displacement =
          segment.startAddress + fixup.offset >= segment.dispPragmaOffset ? (segment.displacement ?? 0) : 0;
        const instructionAddress = (segment.startAddress + displacement + fixup.offset) & 0xffff;
        const dist = m6502BranchDistance(value.asWord(), instructionAddress);
        if (dist < -128 || dist > 127) {
          this.reportAssemblyError("Z0403", fixup.sourceLine, null, dist);
          return false;
        }
        emittedCode[fixup.offset + 1] = dist & 0xff;
        return true;
      }
      case FixupType.ZeroPage: {
        const address = value.asLong();
        if (address < 0 || address > 0xff) {
          this.reportAssemblyError("M1006", fixup.sourceLine, null, formatAddress(address));
          return false;
        }
        emittedCode[fixup.offset] = address;
        return true;
      }
    }
    return super.resolveCpuFixup(fixup, value);
  }
}

/** `$12`, `$1234`, or a decimal for a negative value */
function formatAddress(value: number): string {
  if (value < 0) return value.toString();
  return "$" + value.toString(16).toUpperCase().padStart(value > 0xff ? 4 : 2, "0");
}
