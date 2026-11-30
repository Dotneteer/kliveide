import { MemorySectionType } from "@abstractions/MemorySection";
import { HistoryKind, type HistoryRecord } from "@common/history/historyRecord";
import { MemorySection } from "@renderer/appIde/disassemblers/common-types";
import { createDisassembler } from "@renderer/appIde/disassemblers/createDisassembler";
import type { CpuKind } from "@common/machines/info-types";

/*
 * Disassembles history records one instruction at a time, from the bytes the record captured - not
 * from today's memory, so self-modifying code reads as it ran (`dev/plans/EXECUTION_HISTORY_VIEWER_PLAN.md`
 * D5, T12). The disassembler sees the record's four bytes at offset 0 and prints them at the record's
 * PC (`setAddressOffset`). Results are cached by (PC, bytes): a loop's instructions repeat across
 * thousands of rows, so the cache turns a full-ring filter into a few hundred disassemblies.
 */

export type HistoryInstruction = {
  text: string;
  length: number;
  /** The label names the resolver substituted into `text`, so a view can tint them */
  names?: string[];
};

export type HistoryLabelLookup = (address: number) => string | undefined;

export class HistoryDisassemblyCache {
  private readonly cache = new Map<string, HistoryInstruction>();

  /**
   * @param cpu The machine's CPU (the Z80N decodes the Next's extended instructions)
   * @param labelOf The name of an address, for operands: the shared resolver's
   * (`annotations/symbolResolver.ts`), so build symbols, annotations and ROM labels all name here
   */
  constructor(
    private readonly cpu: CpuKind | undefined,
    private readonly labelOf?: HistoryLabelLookup
  ) {}

  /** The cached instruction of a record, or undefined before `disassemble` ran for it */
  peek(record: HistoryRecord): HistoryInstruction | undefined {
    return this.cache.get(this.key(record));
  }

  /** Disassembles a record's instruction (an event record has none) */
  async disassemble(record: HistoryRecord): Promise<HistoryInstruction | undefined> {
    if (record.kind !== HistoryKind.Instruction) return undefined;
    const key = this.key(record);
    const cached = this.cache.get(key);
    if (cached) return cached;
    const disassembler = createDisassembler(
      this.cpu,
      [new MemorySection(0, 3, MemorySectionType.Disassemble)],
      Uint8Array.from(record.bytes),
      undefined,
      {
        // --- "$1EB7", not a generated "L1EB7": only the compilation's labels are names here
        noLabelPrefix: true,
        operandLabelResolver: this.labelOf ? (operand) => this.labelOf!(operand.operandValue) : undefined
      }
    );
    disassembler.setAddressOffset(record.regs.pc);
    const output = await disassembler.disassemble(0, 0);
    const item = output?.outputItems?.[0];
    const names = (item?.operandCandidates ?? [])
      .map((operand) => operand.resolvedText)
      .filter((name): name is string => !!name);
    const result: HistoryInstruction = {
      text: item?.instruction ?? "???",
      length: Math.max(1, Math.min(4, item?.opCodes?.length ?? 4)),
      ...(names.length ? { names } : {})
    };
    this.cache.set(key, result);
    return result;
  }

  private key(record: HistoryRecord): string {
    const b = record.bytes;
    return `${record.regs.pc}:${b[0]}:${b[1]}:${b[2]}:${b[3]}`;
  }
}
