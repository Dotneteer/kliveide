import { bankSpaceFor } from "@common/annotations/bankSpace";
import { machineCpus } from "@common/machines/machine-registry";
import type { ConditionEnvironment } from "./condition-types";

/*
 * The machine facts a condition is checked against (plan §3.7 rules 3-5), built the same way in the
 * IDE (to validate what is typed) and in the emulator (to arm it), from the machine id and its
 * partition labels. One builder for both sides is what keeps them from disagreeing (C1): a
 * condition the IDE accepted must compile the same way where it runs.
 */

/** The machine ids this needs; the values of `MI_*` in `@common/machines/constants`. */
const MACHINE_ZXNEXT = "zxnext";

/** Everything in a `ConditionEnvironment` except the breakpoint's own kind and the symbols. */
export type ConditionMachineFacts = Omit<ConditionEnvironment, "accessKind" | "symbols">;

/**
 * @param machineId The machine's id
 * @param partitionLabels The machine's `getPartitionLabels()` map; empty when it has no partitions
 */
export function conditionMachineFacts(
  machineId: string | undefined,
  partitionLabels: Record<number, string> | undefined
): ConditionMachineFacts {
  const labels = partitionLabels ?? {};
  const indexes = Object.keys(labels).map(Number);
  const isNext = machineId === MACHINE_ZXNEXT;
  const byLabel = new Map<string, number>();
  for (const index of indexes) byLabel.set(labels[index].toUpperCase(), index);

  return {
    // --- The register and flag names follow the machine's first CPU (CPU_NEUTRAL_DEBUGGING.md §3.3)
    cpu: machineCpus(machineId ?? "")[0]?.kind ?? "z80",
    hasPartitions: indexes.length > 0,
    isNext,
    // --- Annotation labels are bank-local on every machine with a bank space (the plan's §4.6)
    bankLabels: !!bankSpaceFor(machineId),
    parsePartitionLabel: (label) => {
      const upper = label.toUpperCase();
      const exact = byLabel.get(upper);
      if (exact !== undefined) return exact;
      // --- The Next names a RAM page by its hex index; `5` is `05`, as `bp-set` reads it
      if (isNext && /^[0-9A-F]{1,2}$/.test(upper)) {
        const index = parseInt(upper, 16);
        return labels[index] !== undefined ? index : undefined;
      }
      return undefined;
    },
    ...(indexes.length > 0
      ? { partitionRange: { min: Math.min(...indexes), max: Math.max(...indexes) } }
      : {})
  };
}
