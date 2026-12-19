import { beforeEach, describe, expect, it, vi } from "vitest";

/*
 * The Z88's Soft Reset (F8) and Hard Reset (F9) ask before they act (issue #1765): both keys are
 * easy to hit by mistake, a soft reset closes the applications in OZ and a hard reset loses every
 * file in RAM. No is the default and the cancel answer, so Enter or Esc leaves the machine alone.
 */

const { getState, issueMachineCommand, showMessageBox } = vi.hoisted(() => ({
  getState: vi.fn(),
  issueMachineCommand: vi.fn(() => Promise.resolve()),
  showMessageBox: vi.fn()
}));

vi.mock("electron", () => ({
  app: { getPath: vi.fn(() => "/tmp") },
  BrowserWindow: vi.fn(),
  dialog: { showMessageBox }
}));
vi.mock("@main/main-store", () => ({ mainStore: { getState, dispatch: vi.fn() } }));
vi.mock("@main/projects", () => ({ saveKliveProject: vi.fn() }));
vi.mock("@main/registeredMachines", () => ({ setMachineType: vi.fn() }));
vi.mock("@main/settings-utils", () => ({ getSettingValue: vi.fn(), setSettingValue: vi.fn() }));
vi.mock("@common/messaging/MainToEmuMessenger", () => ({ getEmuApi: vi.fn(() => ({ issueMachineCommand })) }));

import { z88ResetRenderer } from "@main/machine-menus/z88-menus";

const emuWindow = { id: "emu" };

/** The menu item with the given id, as the Machine menu builds it */
function item(id: string): { accelerator?: string; click: () => Promise<void> } {
  const found = z88ResetRenderer({ emuWindow }, undefined as never).find((i) => i.id === id);
  if (!found) throw new Error(`No menu item '${id}'`);
  return found as never;
}

describe("Z88 reset confirmation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getState.mockReturnValue({ emulatorState: { machineState: 1 } });
  });

  it.each([
    ["z88_reset", "F8", "reset", "Soft Reset"],
    ["z88_hard_reset", "F9", "restart", "Hard Reset"]
  ])("%s (%s) issues '%s' after Yes", async (id, accelerator, command, title) => {
    showMessageBox.mockResolvedValue({ response: 0 });
    const menuItem = item(id);
    expect(menuItem.accelerator).toBe(accelerator);

    await menuItem.click();

    expect(showMessageBox).toHaveBeenCalledTimes(1);
    const [owner, options] = showMessageBox.mock.calls[0];
    expect(owner).toBe(emuWindow);
    expect(options).toMatchObject({ type: "question", title, buttons: ["Yes", "No"], defaultId: 1, cancelId: 1 });
    expect(issueMachineCommand).toHaveBeenCalledWith(command);
  });

  it.each(["z88_reset", "z88_hard_reset"])("%s does nothing after No", async (id) => {
    showMessageBox.mockResolvedValue({ response: 1 });

    await item(id).click();

    expect(showMessageBox).toHaveBeenCalledTimes(1);
    expect(issueMachineCommand).not.toHaveBeenCalled();
  });

  it("says what each reset keeps and loses", async () => {
    showMessageBox.mockResolvedValue({ response: 1 });
    await item("z88_reset").click();
    await item("z88_hard_reset").click();

    expect(showMessageBox.mock.calls[0][1].message).toMatch(/files in RAM are kept/);
    expect(showMessageBox.mock.calls[1][1].message).toMatch(/Everything in RAM is lost/);
  });
});
