import type { MachineConfigSet, MachineModel } from "@common/machines/info-types";
import type { MessengerBase } from "@common/messaging/MessengerBase";

import { MI_TEC1G } from "@common/machines/constants";
import { Tec1gWasmV2Machine } from "./Tec1gWasmV2Machine";

/**
 * Creates a TEC-1G on its WASM core (`dev/plans/TEC1G_PLAN.md`).
 * @param model The machine model
 * @param config The machine configuration; it overrides the model's configuration
 * @param messenger The messenger to the main process
 */
export function createTec1gMachine(
  model?: MachineModel,
  config?: MachineConfigSet,
  messenger?: MessengerBase
): Tec1gWasmV2Machine {
  return new Tec1gWasmV2Machine(MI_TEC1G, model, config, messenger);
}
