import type { MachineConfigSet, MachineModel } from "@common/machines/info-types";
import type { MessengerBase } from "@common/messaging/MessengerBase";

import { MI_RC2014 } from "@common/machines/constants";
import { Rc2014WasmV2Machine } from "./Rc2014WasmV2Machine";

/**
 * Creates an RC2014 on its WASM core (`dev/plans/RC2014_PLAN.md`).
 * @param model The machine model
 * @param config The machine configuration; it overrides the model's configuration
 * @param messenger The messenger to the main process
 */
export function createRc2014Machine(
  model?: MachineModel,
  config?: MachineConfigSet,
  messenger?: MessengerBase
): Rc2014WasmV2Machine {
  return new Rc2014WasmV2Machine(MI_RC2014, model, config, messenger);
}
