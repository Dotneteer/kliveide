import type { MachineConfigSet, MachineModel } from "@common/machines/info-types";
import type { MessengerBase } from "@common/messaging/MessengerBase";

import { MI_MBC2 } from "@common/machines/constants";
import { Mbc2WasmV2Machine } from "./Mbc2WasmV2Machine";

/**
 * Creates a Z80-MBC2 on its WASM core (`dev/plans/Z80_MBC2_PLAN.md`).
 * @param model The machine model
 * @param config The machine configuration; it overrides the model's configuration
 * @param messenger The messenger to the main process
 */
export function createMbc2Machine(
  model?: MachineModel,
  config?: MachineConfigSet,
  messenger?: MessengerBase
): Mbc2WasmV2Machine {
  return new Mbc2WasmV2Machine(MI_MBC2, model, config, messenger);
}
