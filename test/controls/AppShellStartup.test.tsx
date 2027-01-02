import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { isValidElement } from "react";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetModules();
  vi.restoreAllMocks();
});

// --- The first dynamic import of useIdeStartup pulls in (and transforms) the whole IDE
// --- renderer graph via "@renderer/registry". That costs ~12s on an idle machine and
// --- well past the 30s default when the rest of the suite is competing for CPU.
const IDE_STARTUP_IMPORT_TIMEOUT = 120_000;

describe("app shell startup hooks", () => {
  it("runs IDE startup once and does not own MainToIde IPC registration", async () => {
    const cleanupIpc = vi.fn();
    const registerMainToIdeIpc = vi.fn(() => cleanupIpc);
    const registerIdeCommands = vi.fn();
    const initializeMonaco = vi.fn();
    const setCachedAppServices = vi.fn();
    const setCachedStore = vi.fn();
    const setIsWindows = vi.fn();
    const dispatch = vi.fn();
    const close = vi.fn(() => Promise.resolve());

    vi.stubGlobal("AudioContext", vi.fn(function AudioContext(this: { sampleRate: number; close: typeof close }) {
      this.sampleRate = 44_100;
      this.close = close;
    }));
    vi.spyOn(window, "postMessage").mockImplementation(() => {});
    vi.doMock("@renderer/appIde/MainToIdeIpc", () => ({ registerMainToIdeIpc }));
    vi.doMock("@renderer/appIde/IdeCommands", () => ({ registerIdeCommands }));
    vi.doMock("@renderer/features/editor/monaco/MonacoEditor", () => ({ initializeMonaco }));
    vi.doMock("@renderer/CachedServices", () => ({ setCachedAppServices, setCachedStore }));
    vi.doMock("@renderer/os-utils", () => ({ setIsWindows }));

    const { useIdeStartup } = await import("@renderer/appIde/useIdeStartup");
    const appServices = createAppServices();
    const store = { getState: vi.fn(() => ({ ideStateSynched: false })) };
    const messenger = {};

    const { rerender, unmount } = renderHook(() =>
      useIdeStartup({
        appPath: "/tmp/app",
        appServices: appServices as any,
        dispatch,
        ideLoaded: false,
        isWindows: true,
        messenger: messenger as any,
        store: store as any
      })
    );

    await waitFor(() => expect(initializeMonaco).toHaveBeenCalledTimes(1));
    // --- The "MainToIde" listener is registered at module load in renderer/main.tsx, NOT by this
    // --- hook: a React effect runs after the first commit, by which time the main process may
    // --- already have broadcast its initial state to a channel with no listener (Electron drops
    // --- such messages permanently).
    expect(registerMainToIdeIpc).not.toHaveBeenCalled();
    expect(setCachedAppServices).toHaveBeenCalledWith(appServices);
    expect(setCachedStore).toHaveBeenCalledWith(store);
    expect(registerIdeCommands).toHaveBeenCalledWith(appServices.ideCommandsService);
    expect(dispatch).toHaveBeenCalledWith({
      type: "SET_AUDIO_SAMPLE_RATE",
      payload: { numValue: 44_100 }
    });
    expect(dispatch).toHaveBeenCalledWith({ type: "IDE_LOADED" });
    expect(window.postMessage).toHaveBeenCalledWith({ payload: "removeLoading" }, "*");
    expect(setIsWindows).toHaveBeenCalledWith(true);

    rerender();
    expect(registerIdeCommands).toHaveBeenCalledTimes(1);

    unmount();
    // --- Unmounting must NOT tear down the IPC listener: it is owned by the module-level
    // --- registration and has to outlive any individual React tree.
    expect(cleanupIpc).not.toHaveBeenCalled();
  }, IDE_STARTUP_IMPORT_TIMEOUT);

  it.each([
    [false, true],
    [true, false]
  ])("loads the last IDE project after settings are synced (skipped: %s)", async (skipped, opens) => {
    const skipsLastProjectReopen = vi.fn(() => Promise.resolve(skipped));
    const openFolder = vi.fn(() => Promise.resolve());
    const getAppSettings = vi.fn(() =>
      Promise.resolve({ project: { folderPath: "c:\\workspace\\demo" } })
    );

    vi.stubGlobal("AudioContext", vi.fn(function AudioContext(this: { sampleRate: number; close: () => Promise<void> }) {
      this.sampleRate = 44_100;
      this.close = () => Promise.resolve();
    }));
    vi.spyOn(window, "postMessage").mockImplementation(() => {});
    vi.doMock("@renderer/core/RendererProvider", () => ({
      getGlobalSetting: () => true
    }));
    vi.doMock("@common/messaging/MainApi", () => ({
      createMainApi: () => ({ getAppSettings, openFolder, skipsLastProjectReopen })
    }));
    vi.doMock("@renderer/appIde/MainToIdeIpc", () => ({ registerMainToIdeIpc: vi.fn(() => vi.fn()) }));
    vi.doMock("@renderer/appIde/IdeCommands", () => ({ registerIdeCommands: vi.fn() }));
    vi.doMock("@renderer/features/editor/monaco/MonacoEditor", () => ({ initializeMonaco: vi.fn() }));
    vi.doMock("@renderer/CachedServices", () => ({
      setCachedAppServices: vi.fn(),
      setCachedStore: vi.fn()
    }));
    vi.doMock("@renderer/os-utils", () => ({ setIsWindows: vi.fn() }));

    const { useIdeStartup } = await import("@renderer/appIde/useIdeStartup");
    const store = { getState: vi.fn(() => ({ ideStateSynched: true })) };

    renderHook(() =>
      useIdeStartup({
        appPath: "/tmp/app",
        appServices: createAppServices() as any,
        dispatch: vi.fn(),
        ideLoaded: true,
        isWindows: false,
        messenger: {} as any,
        store: store as any
      })
    );

    if (opens) {
      // --- A plain folder reopened at startup gets the offer to make it a project (decision Q2)
      await waitFor(() => expect(openFolder).toHaveBeenCalledWith("c:/workspace/demo", true));
    } else {
      await waitFor(() => expect(skipsLastProjectReopen).toHaveBeenCalled());
      await Promise.resolve();
      expect(getAppSettings).not.toHaveBeenCalled();
      expect(openFolder).not.toHaveBeenCalled();
    }
  });

  it("runs EMU startup once and does not own MainToEmu IPC registration", async () => {
    const cleanupIpc = vi.fn();
    const registerMainToEmuIpc = vi.fn(() => cleanupIpc);
    const dispatch = vi.fn();
    const setCachedAppServices = vi.fn();
    const setCachedMessenger = vi.fn();
    const setCachedStore = vi.fn();
    const setIsWindows = vi.fn();
    const close = vi.fn(() => Promise.resolve());

    vi.stubGlobal("AudioContext", vi.fn(function AudioContext(this: { sampleRate: number; close: typeof close }) {
      this.sampleRate = 48_000;
      this.close = close;
    }));
    vi.spyOn(window, "postMessage").mockImplementation(() => {});
    vi.doMock("@renderer/appEmu/MainToEmuIpc", () => ({ registerMainToEmuIpc }));
    vi.doMock("@renderer/CachedServices", () => ({
      setCachedAppServices,
      setCachedMessenger,
      setCachedStore
    }));
    vi.doMock("@renderer/os-utils", () => ({ setIsWindows }));

    const { useEmuStartup } = await import("@renderer/appEmu/useEmuStartup");
    const appServices = createAppServices();
    const store = {};
    const messenger = {};

    const { rerender, unmount } = renderHook(() =>
      useEmuStartup({
        appServices: appServices as any,
        dispatch,
        isWindows: true,
        messenger: messenger as any,
        store: store as any
      })
    );

    await waitFor(() => expect(setCachedAppServices).toHaveBeenCalledWith(appServices));
    // --- The "MainToEmu" listener is registered at module load in renderer/main.tsx, NOT by this
    // --- hook: the main process builds the application menu and issues its default
    // --- setMachineType call before this component ever commits.
    expect(registerMainToEmuIpc).not.toHaveBeenCalled();
    expect(setCachedMessenger).toHaveBeenCalledWith(messenger);
    expect(setCachedStore).toHaveBeenCalledWith(store);
    expect(dispatch).toHaveBeenCalledWith({ type: "EMU_LOADED" });
    expect(dispatch).toHaveBeenCalledWith({
      type: "SET_AUDIO_SAMPLE_RATE",
      payload: { numValue: 48_000 }
    });
    expect(window.postMessage).toHaveBeenCalledWith({ payload: "removeLoading" }, "*");
    expect(setIsWindows).toHaveBeenCalledWith(true);

    rerender();
    expect(dispatch.mock.calls.filter(([action]) => action.type === "EMU_LOADED")).toHaveLength(1);

    unmount();
    // --- Unmounting must NOT tear down the IPC listener: it is owned by the module-level
    // --- registration and has to outlive any individual React tree.
    expect(cleanupIpc).not.toHaveBeenCalled();
  });
});

describe("app shell dialog registries and bridges", () => {
  it("keeps every numeric IDE and EMU dialog ID registered", async () => {
    const dialogIds = await import("@common/messaging/dialog-ids");
    const { ideDialogRegistry } = await import("@renderer/appIde/dialogs/ideDialogRegistry");
    const { emuDialogRegistry } = await import("@renderer/appEmu/dialogs/emuDialogRegistry");

    const expectedIdeIds = [
      dialogIds.NEW_PROJECT_DIALOG,
      dialogIds.EXPORT_CODE_DIALOG,
      dialogIds.EXCLUDED_PROJECT_ITEMS_DIALOG,
      dialogIds.FIRST_STARTUP_DIALOG_IDE,
      dialogIds.ABOUT_DIALOG,
      dialogIds.SJASMPLUS_INTEGRATION_DIALOG,
      dialogIds.LZ80N_INTEGRATION_DIALOG,
      dialogIds.MACHINE_SELECT_DIALOG,
      dialogIds.SETTINGS_DIALOG,
      dialogIds.DETECT_CODE_DATA_DIALOG,
      dialogIds.BORIEL_SETUP_DIALOG,
      dialogIds.Z88DK_INTEGRATION_DIALOG,
      dialogIds.MAKE_PROJECT_DIALOG
    ];
    const expectedEmuIds = [
      dialogIds.FIRST_STARTUP_DIALOG_EMU,
      dialogIds.CREATE_DISK_DIALOG,
      dialogIds.Z88_REMOVE_CARD_DIALOG,
      dialogIds.Z88_INSERT_CARD_DIALOG,
      dialogIds.Z88_EXPORT_CARD_DIALOG,
      dialogIds.Z88_CHANGE_RAM_DIALOG,
      dialogIds.JOYSTICK_BINDINGS_DIALOG,
      dialogIds.ABOUT_DIALOG,
      dialogIds.MACHINE_SELECT_DIALOG,
      dialogIds.SETTINGS_DIALOG,
      // --- The Boriel BASIC setup offer opens in the emulator window at the first start
      dialogIds.BORIEL_SETUP_DIALOG,
      // --- The download of a Next model's system software
      dialogIds.NEXT_DISTRO_DIALOG
    ];

    expect(Object.keys(ideDialogRegistry).map(Number).sort((a, b) => a - b)).toEqual(
      expectedIdeIds.sort((a, b) => a - b)
    );
    expect(Object.keys(emuDialogRegistry).map(Number).sort((a, b) => a - b)).toEqual(
      expectedEmuIds.sort((a, b) => a - b)
    );

    for (const dialogId of expectedIdeIds) {
      expect(
        isValidElement(
          ideDialogRegistry[dialogId](undefined, {
            id: `ide-${dialogId}`,
            close: vi.fn(),
            cancel: vi.fn(),
            reject: vi.fn()
          })
        )
      ).toBe(true);
    }
    for (const dialogId of expectedEmuIds) {
      expect(
        isValidElement(
          emuDialogRegistry[dialogId](3, {
            id: `emu-${dialogId}`,
            close: vi.fn(),
            cancel: vi.fn(),
            reject: vi.fn()
          })
        )
      ).toBe(true);
    }
  });

  it("opens IDE dialogs through the renderer bridge", async () => {
    vi.doMock("@renderer/appIde/dialogs/newProject/NewProjectDialog", () => ({
      NewProjectDialog: ({ onClose }: { onClose: () => void }) => (
        <button onClick={onClose}>new project close</button>
      )
    }));
    vi.doMock("@renderer/appIde/dialogs/exportCode/ExportCodeDialog", () => ({
      ExportCodeDialog: ({ onClose }: { onClose: () => void }) => (
        <button onClick={onClose}>export close</button>
      )
    }));
    vi.doMock("@renderer/appIde/dialogs/excludedItems/ExcludedProjectItemsDialog", () => ({
      ExcludedProjectItemsDialog: ({ onClose }: { onClose: () => void }) => (
        <button onClick={onClose}>excluded close</button>
      )
    }));
    vi.doMock("@renderer/appIde/dialogs/FirstStartDialog", () => ({
      FirstStartDialog: ({ onClose }: { onClose: () => void }) => (
        <button onClick={onClose}>first close</button>
      )
    }));

    const { NEW_PROJECT_DIALOG } = await import("@messaging/dialog-ids");
    const { IdeDialogBridge } = await import("@renderer/appIde/IdeDialogBridge");
    const { openRendererDialog } = await import(
      "@renderer/controls/overlay/dialogRequestBridge"
    );
    const { DialogProvider } = await import("@renderer/controls/overlay/DialogProvider");

    function Harness() {
      return <button onClick={() => void openRendererDialog("ide", NEW_PROJECT_DIALOG)}>open</button>;
    }

    render(
      <DialogProvider>
        <IdeDialogBridge />
        <Harness />
      </DialogProvider>
    );
    fireEvent.click(screen.getByText("open"));
    fireEvent.click(await screen.findByText("new project close"));
    await waitFor(() => expect(screen.queryByText("new project close")).not.toBeInTheDocument());
  });

  it("opens EMU dialogs through the renderer bridge with dialog data", async () => {
    vi.doMock("@renderer/appIde/dialogs/FirstStartDialog", () => ({
      FirstStartDialog: ({ onClose }: { onClose: () => void }) => (
        <button onClick={onClose}>first close</button>
      )
    }));
    vi.doMock("@renderer/appEmu/dialogs/z88/removeCard/Z88RemoveCardDialog", () => ({
      Z88RemoveCardDialog: ({
        slot,
        onRemove
      }: {
        slot: number;
        onRemove: (result: { slot: number }) => void;
      }) => (
        <button onClick={() => onRemove({ slot })}>remove {slot}</button>
      )
    }));
    vi.doMock("@renderer/appEmu/dialogs/z88/insertCard/Z88InsertCardDialog", () => ({
      Z88InsertCardDialog: ({ slot, onClose }: { slot: number; onClose: () => void }) => (
        <button onClick={onClose}>insert {slot}</button>
      )
    }));
    vi.doMock("@renderer/appEmu/dialogs/Z88ExportCardDialog", () => ({
      Z88ExportCardDialog: ({ slot, onClose }: { slot: number; onClose: () => void }) => (
        <button onClick={onClose}>export {slot}</button>
      )
    }));
    vi.doMock("@renderer/appEmu/dialogs/z88/changeRam/Z88ChangeRamDialog", () => ({
      Z88ChangeRamDialog: ({ onClose }: { onClose: () => void }) => (
        <button onClick={onClose}>change ram</button>
      )
    }));
    vi.doMock("@renderer/appEmu/dialogs/createDisk/CreateDiskDialog", () => ({
      CreateDiskDialog: ({ onClose }: { onClose: () => void }) => (
        <button onClick={onClose}>create disk</button>
      )
    }));

    const { Z88_REMOVE_CARD_DIALOG } = await import("@common/messaging/dialog-ids");
    const { EmuDialogBridge } = await import("@renderer/appEmu/EmuDialogBridge");
    const { openRendererDialog } = await import(
      "@renderer/controls/overlay/dialogRequestBridge"
    );
    const { DialogProvider } = await import("@renderer/controls/overlay/DialogProvider");

    function Harness() {
      return (
        <button onClick={() => void openRendererDialog("emu", Z88_REMOVE_CARD_DIALOG, 3)}>
          open
        </button>
      );
    }

    render(
      <DialogProvider>
        <EmuDialogBridge />
        <Harness />
      </DialogProvider>
    );
    fireEvent.click(screen.getByText("open"));
    fireEvent.click(await screen.findByText("remove 3"));
    await waitFor(() => expect(screen.queryByText("remove 3")).not.toBeInTheDocument());
  });
});

function createAppServices() {
  return {
    ideCommandsService: {
      registerCommand: vi.fn()
    },
    projectService: {
      getActiveDocumentHubService: vi.fn(),
      createDocumentHubService: vi.fn()
    }
  };
}
