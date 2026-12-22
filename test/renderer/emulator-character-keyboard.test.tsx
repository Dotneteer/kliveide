import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { MachineControllerState } from "@abstractions/MachineControllerState";

const state = vi.hoisted(() => ({ dimMenu: false, emulatorState: { machineState: 0 } }) as any);
vi.mock("@renderer/core/RendererProvider", () => ({ useSelector: (f: (s: any) => unknown) => f(state) }));
const report = vi.hoisted(() => vi.fn());
vi.mock("@renderer/reportError", () => ({ reportMessagingError: report }));

import { useEmulatorKeyboard } from "@renderer/features/emulator/useEmulatorKeyboard";

/** A machine whose keyboard takes characters (`keyboardMode`), and one that takes key positions, as before */
describe("the emulator window's keyboard", () => {
  const machine = { keyboardMode: "characters" as string | undefined, typeKey: vi.fn(), pasteText: vi.fn(), setKeyStatus: vi.fn() };
  const controller = { state: MachineControllerState.Running, machine };
  let hook: ReturnType<typeof mount>;
  const mount = () => renderHook(() => useEmulatorKeyboard({ current: controller } as any));

  const press = (init: KeyboardEventInit, type = "keydown") => {
    const e = new KeyboardEvent(type, { cancelable: true, bubbles: true, ...init });
    window.dispatchEvent(e);
    return e;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    machine.keyboardMode = "characters";
    machine.typeKey.mockReturnValue(true);
    controller.state = MachineControllerState.Running;
    state.dimMenu = false;
    state.emulatorState.machineState = MachineControllerState.Running;
    hook = mount();
    hook.result.current.setKeyData({ KeyY: 7 } as any, { KeyY: "KeyY" } as any);
  });
  afterEach(() => {
    hook.unmount();
    vi.unstubAllGlobals();
  });

  it("types what the host's layout makes of a key, and nothing on the key-up", () => {
    // --- The key left of X types `y` on a German keyboard, where its position is KeyZ
    expect(press({ code: "KeyZ", key: "y" }).defaultPrevented).toBe(true);
    press({ code: "KeyZ", key: "y" }, "keyup");
    expect(machine.typeKey.mock.calls).toEqual([[{ key: "y", ctrl: false, alt: false }]]);
    expect(machine.setKeyStatus).not.toHaveBeenCalled();
  });

  it("repeats with the host's auto-repeat", () => {
    press({ code: "KeyA", key: "a" });
    press({ code: "KeyA", key: "a", repeat: true });
    expect(machine.typeKey).toHaveBeenCalledTimes(2);
  });

  it("leaves the host what the machine does not take", () => {
    machine.typeKey.mockReturnValue(false);
    expect(press({ code: "F5", key: "F5" }).defaultPrevented).toBe(false);
    press({ code: "KeyC", key: "c", metaKey: true });
    expect(machine.typeKey).toHaveBeenCalledTimes(1);
  });

  it("types nothing while the machine is paused or a dialog is open", () => {
    controller.state = MachineControllerState.Paused;
    press({ code: "KeyA", key: "a" });
    controller.state = MachineControllerState.Running;
    state.dimMenu = true;
    hook.rerender();
    press({ code: "KeyA", key: "a" });
    expect(machine.typeKey).not.toHaveBeenCalled();
  });

  it("pastes with Cmd+V and Ctrl+Shift+V; Ctrl+V is typed", async () => {
    vi.stubGlobal("navigator", { clipboard: { readText: async () => "DIR\n" } });
    press({ code: "KeyV", key: "v", metaKey: true });
    press({ code: "KeyV", key: "V", ctrlKey: true, shiftKey: true });
    await vi.waitFor(() => expect(machine.pasteText.mock.calls).toEqual([["DIR\n"], ["DIR\n"]]));
    expect(machine.typeKey).not.toHaveBeenCalled();
    press({ code: "KeyV", key: "v", ctrlKey: true });
    expect(machine.typeKey).toHaveBeenCalledWith({ key: "v", ctrl: true, alt: false });
  });

  it("still presses key positions on every other machine", () => {
    machine.keyboardMode = undefined;
    press({ code: "KeyY", key: "z" });
    press({ code: "KeyY", key: "z" }, "keyup");
    expect(machine.setKeyStatus.mock.calls).toEqual([[7, true], [7, false]]);
    expect(machine.typeKey).not.toHaveBeenCalled();
  });
});
