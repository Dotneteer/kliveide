import type { MachineConfigSet, MachineModel } from "@common/machines/info-types";
import type { MessengerBase } from "@common/messaging/MessengerBase";

import { MI_C64 } from "@common/machines/constants";
import { C64WasmV2Machine } from "./C64WasmV2Machine";

/**
 * Creates a Commodore 64 (`dev/plans/commodore/C64.md`): one WASM core for every model
 * @param model The machine model
 * @param config The machine configuration; it overrides the model's configuration
 * @param messenger The messenger to the main process
 */
export function createC64Machine(model?: MachineModel, config?: MachineConfigSet, messenger?: MessengerBase): C64WasmV2Machine {
  return new C64WasmV2Machine(MI_C64, model, config, messenger);
}
