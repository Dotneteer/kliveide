import { C64_KERNAL_JUMP_TABLE, VIC20_KERNAL_JUMP_TABLE, type KernalEntry } from "@common/commodore/kernalJumpTable";
import { MI_C64, MI_VIC20 } from "@common/machines/constants";

import type { MachineLabel } from "./symbolResolver";

/*
 * The names a machine's documented ROM interface gives fixed addresses (the shared resolver's "machine" source,
 * `symbolResolver.ts`): a Commodore KERNAL's jump table. A machine without such a table has none.
 */
const kernalLabels = (table: readonly KernalEntry[]): readonly MachineLabel[] =>
  table.map(({ name, address }) => ({ name, address, origin: "KERNAL" }));

const LABELS: Readonly<Record<string, readonly MachineLabel[]>> = {
  [MI_C64]: kernalLabels(C64_KERNAL_JUMP_TABLE),
  [MI_VIC20]: kernalLabels(VIC20_KERNAL_JUMP_TABLE)
};

export function machineLabelsOf(machineId: string | undefined): readonly MachineLabel[] | undefined {
  return LABELS[machineId ?? ""];
}
