import { C64_KERNAL_JUMP_TABLE } from "@common/commodore/kernalJumpTable";
import { MI_C64 } from "@common/machines/constants";

import type { MachineLabel } from "./symbolResolver";

/*
 * The names a machine's documented ROM interface gives fixed addresses (the shared resolver's "machine" source,
 * `symbolResolver.ts`): the C64 KERNAL's jump table. A machine without such a table has none.
 */
const C64_LABELS: readonly MachineLabel[] = C64_KERNAL_JUMP_TABLE.map(({ name, address }) => ({
  name,
  address,
  origin: "KERNAL"
}));

export function machineLabelsOf(machineId: string | undefined): readonly MachineLabel[] | undefined {
  return machineId === MI_C64 ? C64_LABELS : undefined;
}
