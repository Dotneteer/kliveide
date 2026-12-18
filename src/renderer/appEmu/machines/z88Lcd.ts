import { MachineControllerState } from "@common/abstractions/MachineControllerState";
import { MC_SCREEN_SIZE, MI_Z88 } from "@common/machines/constants";
import { setMachineConfigAction } from "@common/state/actions";
import type { AppState } from "@common/state/AppState";
import type { Store } from "@common/state/redux-light";
import type { IMachineController } from "@renderer/abstractions/IMachineController";

/**
 * Changes the LCD resolution of the live Cambridge Z88 (Settings › Machine › LCD resolution).
 *
 * The machine is not rebuilt: its configuration gets the new `MC_SCREEN_SIZE` and the machine is
 * hard-reset, as the Z88's Hard Reset command does. So the ROM and the cards stay in their slots,
 * and what OZ wrote into a flash card or an EPROM stays too; only RAM is cleared, as on any hard
 * reset. A running or paused machine restarts; a stopped one is reset and stays stopped.
 *
 * The same route as the card dialogs (`applyCardStateChange`): the store keeps the configuration,
 * and the machine's dynamic configuration, which overrides the one it was built with, carries it.
 * @param store The emulator's store
 * @param controller The live machine's controller
 * @param screenSize The new `MC_SCREEN_SIZE` value, e.g. "640x200"
 * @returns false (and nothing changes) when the live machine is not a Z88
 */
export async function applyZ88LcdSize(
  store: Store<AppState>,
  controller: IMachineController | undefined,
  screenSize: string
): Promise<boolean> {
  const machine = controller?.machine;
  if (machine?.machineId !== MI_Z88) return false;

  const config = { ...(store.getState()?.emulatorState?.config ?? {}), [MC_SCREEN_SIZE]: screenSize };
  store.dispatch(setMachineConfigAction(config), "emu");

  // --- A hard reset acts on the present: in the past the muted journal would drop it
  // --- (REVERSE_DEBUGGING_PLAN D12)
  controller.clearHistoryCursor?.();
  machine.dynamicConfig = config;
  const state = controller.state;
  if (state === MachineControllerState.Running || state === MachineControllerState.Paused) {
    await controller.restart();
  } else {
    await machine.hardReset();
  }
  return true;
}
