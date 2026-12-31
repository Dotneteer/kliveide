import { StrictMode } from "react";
import { describe, expect, it, vi } from "vitest";

import { SettingsDialog } from "@renderer/appIde/dialogs/settings/SettingsDialog";
import { SETTING_IDE_NEX_OUTPUT_FOLDER, SETTING_IDE_SIDEBAR_TO_RIGHT } from "@common/settings/setting-const";
import { MC_SCREEN_SIZE } from "@common/machines/constants";
import { setMachineConfigAction, setMachineTypeAction } from "@state/actions";

import { createMockStore, fireEvent, renderWithProviders, screen, userEvent, waitFor } from "../../react-test-utils";

/*
 * Wiring only: the dialog's decisions are covered headlessly in `settings-controller.test.ts`. This
 * checks that the view renders the pages and rows, and that gestures reach the main process.
 */

const mainApiMock = vi.hoisted(() => ({
  setGlobalSettingsValue: vi.fn(() => Promise.resolve()),
  runUiAction: vi.fn(() => Promise.resolve(undefined))
}));

vi.mock("@renderer/core/MainApi", () => ({ useMainApi: () => mainApiMock }));

describe("SettingsDialog — wiring", () => {
  it("opens on the page it was asked for", () => {
    renderWithProviders(<SettingsDialog data={{ page: "editor" }} onClose={vi.fn()} />);
    expect(screen.getByText("Settings")).toBeInTheDocument();
    expect(screen.getByTestId("settings-page-editor")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("settings-row-tabSize")).toBeInTheDocument();
  });

  it("switches pages", () => {
    renderWithProviders(<SettingsDialog onClose={vi.fn()} />);
    fireEvent.click(screen.getByTestId("settings-page-appearance"));
    expect(screen.getByTestId("settings-row-sidebarToRight")).toBeInTheDocument();
  });

  it("writes a switch through the main process", async () => {
    renderWithProviders(<SettingsDialog data={{ page: "appearance" }} onClose={vi.fn()} />);
    fireEvent.click(screen.getByLabelText("Sidebar on the right"));
    await waitFor(() =>
      expect(mainApiMock.setGlobalSettingsValue).toHaveBeenCalledWith(SETTING_IDE_SIDEBAR_TO_RIGHT, true)
    );
  });

  it("picks an accent", async () => {
    renderWithProviders(<SettingsDialog data={{ page: "appearance" }} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("radio", { name: "Ember" }));
    await waitFor(() => expect(mainApiMock.runUiAction).toHaveBeenCalledWith("set:accent", "ember"));
  });

  it("shows the LCD resolution in force again after its confirmation is answered No", async () => {
    // --- The main process asks before the change; after No it changes nothing, so the store keeps
    // --- 640 x 64 and the dropdown must not go on showing the declined size
    HTMLElement.prototype.hasPointerCapture ??= vi.fn(() => false);
    HTMLElement.prototype.setPointerCapture ??= vi.fn();
    HTMLElement.prototype.releasePointerCapture ??= vi.fn();
    HTMLElement.prototype.scrollIntoView ??= vi.fn();
    const store = createMockStore();
    store.dispatch(setMachineTypeAction("z88"));
    store.dispatch(setMachineConfigAction({ [MC_SCREEN_SIZE]: "640x64" }));
    mainApiMock.runUiAction.mockClear();
    const user = userEvent.setup();
    renderWithProviders(<SettingsDialog data={{ page: "machine" }} onClose={vi.fn()} />, { store });

    const select = screen.getByTestId("settings-select-z88Lcd");
    expect(select).toHaveTextContent("640 x 64");
    await user.click(select);
    await user.click(screen.getByRole("option", { name: "640 x 200" }));

    await waitFor(() => expect(mainApiMock.runUiAction).toHaveBeenCalledWith("set:z88Lcd", "640x200"));
    expect(screen.getByTestId("settings-select-z88Lcd")).toHaveTextContent("640 x 64");
  });

  it("writes a text row on Enter, on leaving the field and on Escape, but never an invalid text", async () => {
    const written = (text: string) =>
      waitFor(() =>
        expect(mainApiMock.setGlobalSettingsValue).toHaveBeenLastCalledWith(SETTING_IDE_NEX_OUTPUT_FOLDER, text)
      );
    const onClose = vi.fn();
    renderWithProviders(<SettingsDialog onClose={onClose} />);
    const field = screen.getByLabelText("Folder of the .nex file");
    fireEvent.change(field, { target: { value: "one" } });
    fireEvent.keyDown(field, { key: "Enter" });
    await written("one");
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: "two" } });
    fireEvent.blur(field);
    await written("two");

    mainApiMock.setGlobalSettingsValue.mockClear();
    fireEvent.change(field, { target: { value: "../three" } });
    fireEvent.blur(field);
    expect(field).toHaveAccessibleDescription("The path must stay inside the project folder");
    expect(mainApiMock.setGlobalSettingsValue).not.toHaveBeenCalled();

    fireEvent.change(field, { target: { value: "four" } });
    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
    await written("four");
    expect(onClose).toHaveBeenCalled();
  });

  it("closes from the footer", () => {
    const onClose = vi.fn();
    renderWithProviders(<SettingsDialog onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    return waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});

describe("SettingsDialog under StrictMode", () => {
  it("still writes after the effect teardown/setup cycle", async () => {
    mainApiMock.runUiAction.mockClear();
    renderWithProviders(
      <StrictMode>
        <SettingsDialog data={{ page: "integrations" }} onClose={vi.fn()} />
      </StrictMode>
    );
    // --- The Integrations page lists SjasmPlus first, then Boriel BASIC
    const [sjasmplus, boriel] = screen.getAllByRole("button", { name: "Configure..." });
    fireEvent.click(sjasmplus);
    await waitFor(() => expect(mainApiMock.runUiAction).toHaveBeenCalledWith("dialog:sjasmplus", undefined));
    expect(boriel).toBeDefined();
  });
});
