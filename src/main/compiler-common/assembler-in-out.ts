import path from "path";

import type { ErrorCodes } from "./assembler-errors";

import { AssemblyModule } from "./assembly-module";
import { IAssemblerErrorInfo, IBinarySegment, IFileLine, IListFileItem, ISourceFileItem, SourceMap, SymbolReferenceInfo, SymbolValueMap, TypedObject } from "@main/compiler-common/abstractions";
import { CommonTokenType } from "./common-tokens";
import type { ProcedureInfo, SourceAnnotation } from "@abstractions/CompilerInfo";
import type { CopperBlock } from "@common/zxnext/copper/copperBlocks";
import type { DmaProgramRecord } from "@common/zxnext/dma/dmaProgram";

/**
 * This class represents the output of the assembler
 */
export class AssemblerOutput<
  TInstruction extends TypedObject,
  TToken extends CommonTokenType
> extends AssemblyModule<TInstruction, TToken> {
  constructor (
    public readonly sourceItem: SourceFileItem,
    caseSensitive: boolean
  ) {
    super(null, caseSensitive);
    this.sourceFileList = [sourceItem];
    this.sourceMap = {};
    this.addressMap = new Map<IFileLine, number[]>();
    this.listFileItems = [];
    this.injectOptions = {};
    this.traceOutput = [];
  }

  /**
   * The segments of the compilation output
   */
  readonly segments: IBinarySegment[] = [];

  /**
   * The errors found during the compilation
   */
  readonly errors: IAssemblerErrorInfo[] = [];

  /**
   * Number of errors. Warnings are in `errors` too (with `isWarning` set) but are not counted: a
   * compilation with warnings only succeeds and emits its code.
   */
  get errorCount (): number {
    return this.errors.filter((e) => !e.isWarning).length;
  }

  /**
   * The model (machine) the code targets, as the CPU assembler numbers its models
   */
  modelType?: number;

  /**
   * Entry address of the code
   */
  entryAddress?: number;

  /**
   * Entry address of the code to use when exporting it
   */
  exportEntryAddress?: number;

  /**
   * Inject options
   */
  injectOptions: Record<string, boolean> = {};

  /**
   * The commands to execute when the compilation is successful
   */
  onSuccessCommands: string[] = [];

  /**
   * The source files involved in this compilation, in
   * their file index order
   */
  readonly sourceFileList: ISourceFileItem[];

  /**
   * Source map information that assigns source file info with
   * the address
   */
  readonly sourceMap: SourceMap;

  /**
   * Source map information that assigns source file info with the address
   */
  readonly addressMap: Map<IFileLine, number[]>;

  /**
   * Items of the list file
   */
  readonly listFileItems: IListFileItem[];

  /**
   * All symbol references recorded during compilation.
   * Each entry describes one use (not definition) of a symbol in source code.
   */
  readonly symbolReferences: SymbolReferenceInfo[] = [];

  /**
   * Trace outputs
   */
  readonly traceOutput: string[];

  /**
   * DeZog-style source annotations (`LOGPOINT` comments), `dev/plans/LOGPOINTS_PLAN.md` §4.7
   */
  readonly debugAnnotations: SourceAnnotation[] = [];

  /**
   * The `.copper` blocks: maximal runs of consecutive `.copper` emissions, with each word's final
   * value (after fixups) and source line (`dev/plans/COPPER_DEBUGGING_PLAN.md` D8)
   */
  readonly copperBlocks: CopperBlock[] = [];

  /** The `.dma` programs, with their bytes after the fixups */
  readonly dmaPrograms: DmaProgramRecord[] = [];

  /**
   * The `.proc`/`.endp` blocks' extents (`dev/plans/PROFILER_PLAN.md` D7): the profiler rolls time up
   * per procedure, and the editor outline shows them
   */
  readonly procedures: ProcedureInfo[] = [];

  /**
   * ZX Spectrum Next NEX file configuration
   */
  nexConfig: NexConfiguration = new NexConfiguration();

  /**
   * Indicates if automatic Next defaults are active (set when .model next is used)
   */
  isNextAutoMode?: boolean;

  /**
   * Segments created without explicit .bank pragma (unbanked segments).
   * Used for mapping to bank 2 during NEX file export.
   */
  unbankedSegments?: IBinarySegment[];

  /**
   * Adds the specified information to the address map
   * @param fileIndex File index
   * @param line Source line number
   * @param address Address
   */
  addToAddressMap (fileIndex: number, line: number, address: number): void {
    const sourceInfo: IFileLine = { fileIndex, line };
    const addressList = this.addressMap.get(sourceInfo);
    if (addressList) {
      addressList.push(address);
    } else {
      this.addressMap.set(sourceInfo, [address]);
    }
  }
}

/**
 * A single segment of the code compilation
 */
export class BinarySegment implements IBinarySegment {
  /**
   * The bank of the segment
   */
  bank?: number;

  /**
   * Flag indicating if this bank segment should be exported to NEX file
   * Default: true for Next model banks, ignored for other models
   */
  nexExport: boolean = true;

  /**
   * Start offset used for banks
   */
  bankOffset: number;

  /**
   * Maximum code length of this segment
   */
  maxCodeLength?: number;

  /**
   * Start address of the compiled block
   */
  startAddress: number;

  /**
   * Optional displacement of this segment
   */
  displacement?: number;

  /**
   * The current assembly address when the .disp pragma was used
   */
  dispPragmaOffset?: number;

  /**
   * Intel hex start address of this segment
   */
  xorgValue?: number;

  /**
   * Emitted binary code
   */
  emittedCode: number[] = [];

  /**
   * Signs if segment overflow has been detected
   */
  overflowDetected: boolean = false;

  /**
   * Shows the offset of the instruction being compiled
   */
  currentInstructionOffset?: number;

  /**
   * The current code generation offset
   */
  get currentOffset (): number {
    return this.emittedCode.length;
  }

  /**
   * Emits the specified byte to the segment
   * @param data Byte to emit
   * @returns Null, if byte emitted; otherwise, error message
   */
  emitByte (data: number): ErrorCodes | null {
    this.emittedCode.push(data & 0xff);
    if (
      this.startAddress + this.emittedCode.length > 0x10000 &&
      !this.overflowDetected
    ) {
      this.overflowDetected = true;
      return "Z0410";
    }
    if (
      this.emittedCode.length > this.maxCodeLength &&
      !this.overflowDetected
    ) {
      this.overflowDetected = true;
      return "Z0411";
    }
    return null;
  }
}

/**
 * Represents a compilation error
 */
export class AssemblerErrorInfo implements IAssemblerErrorInfo {
  constructor (
    public readonly errorCode: ErrorCodes,
    public readonly filename: string,
    public readonly line: number,
    public readonly startPosition: number,
    public readonly endPosition: number | null,
    public readonly startColumn: number,
    public readonly endColumn: number | null,
    public readonly message: string,
    public readonly isWarning?: boolean
  ) {}
}

/**
 * Describes a source file item
 */
export class SourceFileItem implements ISourceFileItem {
  public readonly filename: string;

  constructor (filename: string) {
    this.filename = path.normalize(filename).replace(/\\/g, "/");
  }

  /**
   * Optional parent item
   */
  parent?: SourceFileItem;

  /**
   * Included files
   */
  readonly includes: SourceFileItem[] = [];

  /**
   * Adds the specified item to the "includes" list
   * @param childItem Included source file item
   * @returns True, if including the child item is OK;
   * False, if the inclusion would create a circular reference,
   * or the child is already is in the list
   */
  include (childItem: SourceFileItem): boolean {
    let current: SourceFileItem = this;
    while (current) {
      if (current.filename === childItem.filename) {
        return false;
      }
      current = current.parent;
    }
    if (this.containsInIncludeList(childItem)) {
      return false;
    }
    this.includes.push(childItem);
    childItem.parent = this;
    return true;
  }

  /**
   * Checks if this item already contains the specified child item in
   * its "includes" list
   * @param childItem Child item to check
   * @returns True, if this item contains the child item; otherwise, false
   */
  containsInIncludeList (childItem: SourceFileItem): boolean {
    return this.includes.some(c => c.filename === childItem.filename);
  }
}

/**
 * Represents the input options of the compiler
 */
export class AssemblerOptions {
  /**
   * Predefined compilation symbols
   */
  predefinedSymbols: SymbolValueMap = {};

  /**
   * The default start address of the compilation
   */
  defaultStartAddress?: number;

  /**
   * The current ZX Spectrum model
   */
  currentModel: number = 1; // The Z80 assembler's Spectrum 48

  /**
   * The maximum number of errors to report within a loop
   */
  maxLoopErrorsToReport = 16;

  /**
   * Indicates that assembly symbols should be case sensitively.
   */
  useCaseSensitiveSymbols: boolean = false;

  /**
   * Allows flexible use of DEFx pragmas
   */
  flexibleDefPragmas: boolean = false;

  /**
   * Accepts the ZX Spectrum Next's extra instructions whatever the model (Klive BASIC's `zxnext`
   * option, as zxbc's `--zxnext`)
   */
  allowNextInstructions: boolean = false;

  /**
   * Provides the absolute file path of a source item
   * @param sourceItem Source item
   * @returns Absolute file path
   */
  getFullSourcePath?: (sourceItem: ISourceFileItem) => Promise<string | null>;
}

/**
 * Screen types supported by NEX format
 */
export type NexScreenType = "l2" | "layer2" | "ula" | "lores" | "hires" | "hicolor" | "l2_320" | "l2_640";

/**
 * File handle modes for NEX
 */
export type NexFileHandleMode = "close" | "open" | number;

/**
 * NEX screen configuration
 */
export interface NexScreenConfig {
  type: NexScreenType;
  filename?: string;
  paletteOffset?: number;
}

/**
 * Configuration for ZX Spectrum Next NEX file generation
 */
export class NexConfiguration {
  /**
   * Output NEX filename (required)
   */
  filename?: string;

  /**
   * RAM requirement: 768 or 1792 (KB)
   */
  ramSize: number = 768;

  /**
   * Border color (0-7)
   */
  borderColor: number = 0;

  /**
   * Minimum required core version
   */
  coreVersion: { major: number; minor: number; subminor: number } = {
    major: 0,
    minor: 0,
    subminor: 0
  };

  /**
   * Stack pointer value on entry
   */
  stackAddr?: number;

  /**
   * Entry address (PC on start), 0 = load only without running
   */
  entryAddr?: number;

  /**
   * Entry bank (0-111) mapped to slot 3 on entry
   */
  entryBank: number = 0;

  /**
   * File handle mode after loading
   */
  fileHandle: NexFileHandleMode = "close";

  /**
   * Preserve Next hardware registers (true) or reset (false)
   */
  preserveRegs: boolean = false;

  /**
   * Loading screen configuration
   */
  screen?: NexScreenConfig;

  /**
   * Palette file (512 bytes); it gets into the NEX file only with a screen the loader reads a palette for
   */
  paletteFile?: string;

  /**
   * Copper code file; it is not put into the NEX file, as the loader does not read it
   */
  copperFile?: string;

  /**
   * Files whose bytes follow the last bank, in this order; the loader ignores them
   */
  appendFiles: string[] = [];

  /**
   * Loading bar configuration
   */
  loadingBar: {
    enabled: boolean;
    color: number;
    delay: number;
    startDelay: number;
  } = {
    enabled: false,
    color: 2,
    delay: 0,
    startDelay: 0
  };
}
