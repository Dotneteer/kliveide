import type { MachineConfigSet, MachineModel } from "@common/machines/info-types";
import type { MessengerBase } from "@common/messaging/MessengerBase";

import { MI_VIC20 } from "@common/machines/constants";
import { Vic20WasmV2Machine } from "./Vic20WasmV2Machine";

/**
 * Creates a VIC-20 (`dev/plans/commodore/VIC20.md`): one WASM core for every model
 * @param model The machine model
 * @param config The machine configuration; it overrides the model's configuration
 * @param messenger The messenger to the main process
 */
export function createVic20Machine(model?: MachineModel, config?: MachineConfigSet, messenger?: MessengerBase): Vic20WasmV2Machine {
  return new Vic20WasmV2Machine(MI_VIC20, model, config, messenger);
}
