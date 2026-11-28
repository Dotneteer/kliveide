import { ICustomDisassembler } from "./z80-disassembler/custom-disassembly";
import { toDecimal3 } from "../services/ide-commands";
import {
  DisassemblyItem,
  DisassemblyOptions,
  DisassemblyOutput,
  DisassemblyOperandInfo,
  DisassemblyOperandPragma,
  FetchResult,
  MemorySection
} from "./common-types";
import { intToX2, intToX4 } from "./utils";
import { MemorySectionType } from "@abstractions/MemorySection";

/**
 * What every CPU's disassembler shares: the memory map's sections (code, byte and word arrays, skips),
 * fetching with wrap-around, labels, the operand-label resolver and the custom-disassembler API. A CPU's
 * disassembler decodes one instruction in `disassembleOperation` (`Z80Disassembler`, `M6502Disassembler`;
 * `dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §3.3).
 */
export abstract class DisassemblerBase {
  protected _customDisassembler: ICustomDisassembler | null;
  protected _output = new DisassemblyOutput();
  protected _offset = 0;
  protected _opOffset = 0;
  protected _currentOpCodes: number[] = [];
  protected _operandIndex = 0;
  protected _decimalMode = false;
  protected _overflow = false;
  protected _addressOffset = 0;

  /**
   * Initializes a new instance of the disassembler
   * @param memorySections Memory map for disassembly
   * @param memoryContents The contents of the memory to disassemble
   *
   */
  constructor(
    public readonly memorySections: MemorySection[],
    public readonly memoryContents: Uint8Array,
    public readonly partitionLabels?: string[],
    public readonly options?: DisassemblyOptions
  ) {
    this.memorySections = memorySections;
    this.memoryContents = memoryContents;
    this._decimalMode = options?.decimalMode ?? false;
  }

  /**
   * Sets the address offset for the disassembly
   * @param addressOffset Address offset to use
   */
  setAddressOffset(addressOffset: number): void {
    this._addressOffset = addressOffset;
  }

  /**
   * Allows to set a custom disassembler
   * @param custom
   */
  setCustomDisassembler(custom: ICustomDisassembler): void {
    this._customDisassembler = custom;
    custom.setDisassemblyApi({
      decimalMode: this._decimalMode,
      getMemoryContents: () => this.memoryContents,
      getOffset: () => this._offset,
      fetch: () => this.apiFetch(),
      peek: (ahead?: number) => this.peek(ahead),
      // --- A custom disassembler addresses its items by offset into the memory it reads, as
      // --- `peek` reports it; the listing's numbering adds the address offset, exactly as
      // --- `decodeInstruction` does for every built-in item. Without it a bank listed at $C000
      // --- showed its OZ calls at $0029.
      addDisassemblyItem: (item: DisassemblyItem) =>
        this._output.addItem({ ...item, address: (item.address + this._addressOffset) & 0xffff }),
      createLabel: (address: number) => this._output.createLabel(address),
      getRomPage: () => {
        if (this.options && this.options.getRomPage) {
          return this.options.getRomPage();
        }
        return -1;
      }
    });
  }

  /**
   * Disassembles the memory from the specified start address with the given endAddress
   * @param startAddress The start address of the disassembly
   * @param endAddress The end address of the disassembly
   * @param cancellationToken Cancellation token to abort disassembly
   * @param batchPause Optional break after a disassembly batch
   * @returns The disassembly output, if finished; or null, if cancelled
   */
  async disassemble(startAddress = 0x0000, endAddress = 0xffff): Promise<DisassemblyOutput | null> {
    this._output = new DisassemblyOutput();
    if (endAddress > this.memoryContents.length) {
      endAddress = this.memoryContents.length - 1;
    }
    const refSection = new MemorySection(startAddress, endAddress);

    // --- Let's go through the memory sections
    for (const section of this.memorySections) {
      const toDisassemble = section.intersect(refSection);
      if (!toDisassemble) {
        continue;
      }
      switch (section.sectionType) {
        case MemorySectionType.Disassemble:
          await this.disassembleSection(toDisassemble);
          break;

        case MemorySectionType.ByteArray:
          await this.generateByteArray(toDisassemble);
          break;

        case MemorySectionType.WordArray:
          await this.generateWordArray(toDisassemble);
          break;

        case MemorySectionType.Skip:
          this.generateSkipOutput(toDisassemble);
          break;
      }
    }
    return this._output;
  }

  /**
   * Creates disassembler output for the specified section
   * @param section Section information
   */
  protected async disassembleSection(section: MemorySection): Promise<void> {
    this._customDisassembler?.startSectionDisassembly(section);
    this._offset = section.startAddress;
    this._overflow = false;
    const endOffset = section.endAddress;
    while (this._offset <= endOffset && !this._overflow) {
      // --- Disassemble the current item. A fresh opcode array first: the previous item holds the
      // --- last one by reference, and a custom disassembler's `fetch` pushes onto it - so the
      // --- instruction before every OZ call or RST 28 showed the custom item's bytes as its own.
      this._currentOpCodes = [];
      const customTakes = this._customDisassembler?.beforeInstruction(this.peek()) ?? false;
      if (!customTakes) {
        const item = this.disassembleOperation();
        if (item) {
          this._output.addItem(item);
        }
        this._customDisassembler?.afterInstruction(item);
      }
    }
    this.labelFixup();
  }

  /**
   * Generates byte array output for the specified section
   * @param section Section information
   */
  protected async generateByteArray(section: MemorySection): Promise<void> {
    const length = section.endAddress - section.startAddress + 1;
    for (let i = 0; i < length; i += 8) {
      let bytes: string[] = [];
      for (let j = 0; j < 8; j++) {
        if (i + j >= length) {
          break;
        }
        const byte = this.memoryContents[section.startAddress + i + j];
        bytes.push(this._decimalMode ? toDecimal3(byte) : `$${intToX2(byte)}`);
      }

      const startAddress = (section.startAddress + i) & 0xffff;
      this._output.addItem({
        address: startAddress,
        instruction: ".defb " + bytes.join(", ")
      });
    }
  }

  /**
   * Generates word array output for the specified section
   * @param section Section information
   */
  protected async generateWordArray(section: MemorySection): Promise<void> {
    const length = section.endAddress - section.startAddress + 1;
    for (let i = 0; i < length; i += 8) {
      if (i + 1 >= length) {
        break;
      }
      let words: string[] = [];
      for (let j = 0; j < 8; j += 2) {
        if (i + j + 1 >= length) {
          break;
        }
        const value =
          this.memoryContents[section.startAddress + i + j] +
          (this.memoryContents[section.startAddress + i + j + 1] << 8);
        words.push(
          this._decimalMode ? (value & 0xffff).toString(10) : `$${intToX4(value & 0xffff)}`
        );
      }

      const startAddress = (section.startAddress + i) & 0xffff;
      this._output.addItem({
        address: startAddress,
        instruction: ".defw " + words.join(", ")
      });
    }
    if (length % 2 === 1) {
      await this.generateByteArray(new MemorySection(section.endAddress, section.endAddress));
    }
  }

  /**
   * Generates skip output for the specified section
   * @param section Section information
   */
  protected generateSkipOutput(section: MemorySection): void {
    this._output.addItem({
      address: section.startAddress,
      instruction:
        ".skip " +
        (this._decimalMode
          ? (section.endAddress - section.startAddress + 1).toString(10)
          : `$${intToX4(section.endAddress - section.startAddress + 1)}`)
    });
  }

  /**
   * Fetches the next byte to disassemble
   */
  protected fetch(): number {
    if (this._offset >= this.memoryContents.length) {
      this._offset = 0;
      this._overflow = true;
    }
    const value = this.memoryContents[this._offset++];
    this._currentOpCodes.push(value);
    return value;
  }

  /**
   * Fetches the next word to disassemble
   */
  protected fetchWord(): number {
    const l = this.fetch();
    const h = this.fetch();
    return ((h << 8) | l) & 0xffff;
  }

  /**
   * Fetches the next byte to disassemble (for the custom API)
   */
  protected apiFetch(): FetchResult {
    const opcode = this.fetch();
    return {
      offset: this._offset,
      overflow: this._overflow,
      opcode
    };
  }

  /**
   * Fetches the next byte from the stream to disassemble
   */
  protected peek(ahead?: number): FetchResult {
    let overflow = false;
    ahead = ahead ?? 0;
    let offset = this._offset + ahead;
    if (offset >= this.memoryContents.length) {
      offset = offset % this.memoryContents.length;
      overflow = true;
    }
    const opcode = this.memoryContents[offset];
    return {
      offset,
      overflow,
      opcode
    };
  }

  /**
   * Resolves a 16-bit operand to an optional display label.
   */
  protected resolveOperandLabel(
    pragma: DisassemblyOperandPragma,
    operandValue: number,
    defaultText: string,
    disassemblyItem: DisassemblyItem
  ): string {
    const operandIndex = this._operandIndex++;
    const operandInfo: DisassemblyOperandInfo = {
      instructionAddress: disassemblyItem.address,
      instructionOffset: this._opOffset,
      operandIndex,
      operandValue,
      pragma,
      defaultText
    };
    disassemblyItem.operandCandidates ??= [];
    disassemblyItem.operandCandidates.push(operandInfo);

    const resolver = this.options?.operandLabelResolver;
    if (!resolver) {
      return defaultText;
    }
    const resolved = resolver(operandInfo);
    if (!resolved || resolved.length === 0) {
      return defaultText;
    }
    // --- Remember what went in, so a view can find the name again inside the finished instruction.
    operandInfo.resolvedText = resolved;
    return resolved;
  }

  /**
   * Fixes the labels within the disassembly output
   */
  protected labelFixup(): void {
    for (const label of this._output.labels) {
      const outputItem = this._output.get(label[0]);
      if (outputItem) {
        outputItem.hasLabel = true;
      }
    }
  }

  /**
   * Decodes the instruction at `_offset` into a disassembly item, advancing past it
   */
  protected abstract disassembleOperation(): DisassemblyItem;
}
