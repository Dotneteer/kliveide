import type { MachineConfigSet, MachineModel } from "@common/machines/info-types";
import type { MessengerBase } from "@common/messaging/MessengerBase";

import { MI_SOUTHERN_CROSS } from "@common/machines/constants";
import { ScWasmV2Machine } from "./ScWasmV2Machine";

/**
 * Creates a Southern Cross Computer on its WASM core (`dev/plans/SOUTHERN_CROSS_PLAN.md`).
 * @param model The machine model
 * @param config The machine configuration; it overrides the model's configuration
 * @param messenger The messenger to the main process
 */
export function createScMachine(
  model?: MachineModel,
  config?: MachineConfigSet,
  messenger?: MessengerBase
): ScWasmV2Machine {
  return new ScWasmV2Machine(MI_SOUTHERN_CROSS, model, config, messenger);
}
