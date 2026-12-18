import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MenuItemConstructorOptions } from "electron";

/*
 * Issue #1742: View › Minimap shows or hides the code editor's minimap. It is a checkbox bound to the
 * `editorOptions.showMinimap` setting, shown with the IDE window's other parts.
 */

const { settings, setSettingValue } = vi.hoisted(() => ({
  settings: {} as Record<string, unknown>,
  setSettingValue: vi.fn()
}));

vi.mock("electron", () => ({ app: { getPath: () => "/tmp" }, dialog: {}, shell: {}, BrowserWindow: class {} }));
vi.mock("@main/main-store", () => ({ mainStore: { getState: () => ({}), dispatch: vi.fn() } }));
vi.mock("@main/projects", () => ({ saveKliveProject: vi.fn() }));
vi.mock("@main/floating-windows-host", () => ({ ideApiForDocument: vi.fn() }));
vi.mock("@messaging/MainToIdeMessenger", () => ({ getIdeApi: vi.fn() }));
vi.mock("@main/emu-window-sizing", () => ({ fitEmuWindowToScreen: vi.fn() }));
vi.mock("@main/emu-full-screen-mode", () => ({ isAnyFullScreen: () => false, toggleEmuFullScreenMode: vi.fn() }));
vi.mock("@main/settings-utils", async () => {
  const { KliveGlobalSettings } = await import("@common/settings/setting-definitions");
  const getSettingDefinition = (id: string) => KliveGlobalSettings[id] ?? null;
  return {
    appSettings: {},
    saveAppSettings: vi.fn(),
    getSettingDefinition,
    getSettingValue: (id: string) => settings[id] ?? getSettingDefinition(id)?.defaultValue,
    setSettingValue
  };
});
vi.mock("@main/index", () => ({ isEmuWindowFocused: () => false, isIdeWindowFocused: () => true }));

import { SETTING_EDITOR_SHOW_MINIMAP } from "@common/settings/setting-const";
import { KliveGlobalSettings } from "@common/settings/setting-definitions";
import { createViewMenu } from "@main/menus/view-menu";

const context = () =>
  ({
    appState: {},
    emuWindow: { isDestroyed: () => false },
    ideWindow: {},
    ideWindowVisible: true,
    emuWindowFocused: false,
    ideFocus: true,
    shortcuts: {},
    machineMenus: undefined,
    ensureIdeWindow: vi.fn(),
    hideIdeWindow: vi.fn(),
    focusedWindow: vi.fn()
  }) as any;

const minimapItem = () =>
  (createViewMenu(context()).submenu as MenuItemConstructorOptions[]).find(
    (i) => i.id === `Setting_${SETTING_EDITOR_SHOW_MINIMAP}`
  );

describe("View › Minimap (issue #1742)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of Object.keys(settings)) delete settings[key];
  });

  it("is a boolean IDE setting that shows the minimap by default", () => {
    const definition = KliveGlobalSettings[SETTING_EDITOR_SHOW_MINIMAP];
    expect(definition?.type).toBe("boolean");
    expect(definition?.defaultValue).toBe(true);
    expect(definition?.boundTo).toBe("ide");
    expect(definition?.saveWithIde).toBe(true);
  });

  it("is a checked checkbox in the View menu by default", () => {
    const item = minimapItem();
    expect(item?.type).toBe("checkbox");
    expect(item?.label).toBe("Minimap");
    expect(item?.checked).toBe(true);
  });

  it("is unchecked once the minimap is hidden", () => {
    settings[SETTING_EDITOR_SHOW_MINIMAP] = false;
    expect(minimapItem()?.checked).toBe(false);
  });

  it("saves the new state when clicked", () => {
    minimapItem()!.click!({ checked: false } as any, undefined as any, undefined as any);
    expect(setSettingValue).toHaveBeenCalledWith(SETTING_EDITOR_SHOW_MINIMAP, false);
  });
});
