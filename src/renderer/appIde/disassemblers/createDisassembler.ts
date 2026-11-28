import type { CpuKind } from "@common/machines/info-types";

import { machineCpus } from "@common/machines/machine-registry";
import type { DisassemblyOptions, MemorySection } from "./common-types";
import type { DisassemblerBase } from "./disassembler-base";
import { M6502Disassembler } from "./m6502-disassembler/m6502-disassembler";
import { Z80Disassembler } from "./z80-disassembler/z80-disassembler";

/*
 * The disassembler for a CPU (`dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §3.3): a view that follows
 * the running machine asks here instead of constructing `Z80Disassembler`. A view of a Z80-only file or
 * ROM (a NEX file, the Next's firmware, a Z80 ROM's annotations) keeps its own.
 */

/** The instruction set of a machine's first CPU (undefined for an unknown machine) */
export function cpuKindOf(machineId: string | undefined): CpuKind | undefined {
  return machineId ? machineCpus(machineId)[0]?.kind : undefined;
}

/**
 * A disassembler for the CPU: the 6502's for `m6502`, the Z80's otherwise; on a Z80N the Next's
 * extended instructions are decoded unless the options say otherwise
 */
export function createDisassembler(
  cpu: CpuKind | undefined,
  memorySections: MemorySection[],
  memoryContents: Uint8Array,
  partitionLabels?: string[],
  options?: DisassemblyOptions
): DisassemblerBase {
  if (cpu === "m6502") return new M6502Disassembler(memorySections, memoryContents, partitionLabels, options);
  return new Z80Disassembler(memorySections, memoryContents, partitionLabels, {
    allowExtendedSet: cpu === "z80n",
    ...options
  });
}
