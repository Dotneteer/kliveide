import { MI_C64 } from "./constants";
import { machineRegistry } from "./machine-registry";
import { c64ProfileOf } from "@emu/machines/commodore/c64/c64Profiles";

/**
 * Whether a machine's model has a keyboard to show in the keyboard split. The C64GS has none (8c); a
 * machine with a front panel has its keys on the panel (`dev/ai/front-panel-machines.md`); every other
 * machine has one.
 */
export function machineHasKeyboard(machineId: string | undefined, modelId: string | undefined): boolean {
  if (machineId && machineRegistry.find((m) => m.machineId === machineId)?.frontPanel) return false;
  return machineId !== MI_C64 || c64ProfileOf(modelId).keyboard;
}
