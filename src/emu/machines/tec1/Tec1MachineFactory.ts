import type { MachineConfigSet, MachineModel } from "@common/machines/info-types";
import type { MessengerBase } from "@common/messaging/MessengerBase";

import { MI_TEC1 } from "@common/machines/constants";
import { Tec1WasmV2Machine } from "./Tec1WasmV2Machine";

/**
 * Creates a TEC-1 on its WASM core (`dev/plans/TEC1_PLAN.md`).
 * @param model The machine model
 * @param config The machine configuration; it overrides the model's configuration
 * @param messenger The messenger to the main process
 */
export function createTec1Machine(
  model?: MachineModel,
  config?: MachineConfigSet,
  messenger?: MessengerBase
): Tec1WasmV2Machine {
  return new Tec1WasmV2Machine(MI_TEC1, model, config, messenger);
}
