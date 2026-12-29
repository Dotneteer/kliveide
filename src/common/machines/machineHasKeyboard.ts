import { MC_TEC1G_CONFIG, MI_C64, MI_MBC2, MI_RC2014, MI_TEC1G, MI_VIC20 } from "./constants";
import type { MachineConfigSet } from "./info-types";
import { machineRegistry } from "./machine-registry";
import { c64ProfileOf } from "@emu/machines/commodore/c64/c64Profiles";

/**
 * Whether a machine's model has a keyboard to show in the keyboard split. The C64GS has none (8c); a
 * machine with a front panel has its keys on the panel (`dev/ai/front-panel-machines.md`), except the TEC-1G while
 * its CONFIG switch K selects the matrix keyboard (`dev/plans/TEC1G_PLAN.md` §3.6); the Z80-MBC2's and the RC2014's keyboard
 * is their terminal's, which is the PC's own (`dev/plans/Z80_MBC2_PLAN.md` §3.2); the VIC-20's
 * virtual keyboard comes with step 9l of its plan (`dev/plans/commodore/VIC20.md`); every other machine has one.
 */
export function machineHasKeyboard(
  machineId: string | undefined,
  modelId: string | undefined,
  config?: MachineConfigSet
): boolean {
  if (machineId === MI_TEC1G) return (Number(config?.[MC_TEC1G_CONFIG] ?? 0) & 0x01) !== 0;
  if (machineId === MI_MBC2 || machineId === MI_RC2014 || machineId === MI_VIC20) return false;
  if (machineId && machineRegistry.find((m) => m.machineId === machineId)?.frontPanel) return false;
  return machineId !== MI_C64 || c64ProfileOf(modelId).keyboard;
}
