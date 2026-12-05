/**
 * The Spectrum media strip's insert/eject buttons: they hand the medium to the main process,
 * which runs the Machine menu's own insert (file dialog) and eject commands.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { renderWithProviders, screen, createMockStore, act, fireEvent } from "../react-test-utils";
import { SpectrumMediaToolArea } from "@renderer/appEmu/machines/SpectrumMediaToolArea";
import {
  setDriveStatusAction,
  setMachineConfigAction,
  setMachineTypeAction,
  setMediaAction,
  setTapeStatusAction
} from "@state/actions";
import { encodeCbmDriveStatus } from "@common/commodore/driveStatus";
import { encodeCbmTapeStatus } from "@common/commodore/tapeStatus";
import { MC_DISK_SUPPORT, MI_C64 } from "@common/machines/constants";

const main = {
  selectMediaFile: vi.fn().mockResolvedValue(undefined),
  ejectMediaFile: vi.fn().mockResolvedValue(undefined)
};
vi.mock("@renderer/core/MainApi", () => ({ useMainApi: () => main }));
vi.mock("@renderer/controls/Icon", () => ({
  Icon: ({ iconName }: any) => <span data-icon={iconName} />
}));

describe("SpectrumMediaToolArea", () => {
  beforeEach(() => {
    main.selectMediaFile.mockClear();
    main.ejectMediaFile.mockClear();
  });

  it("offers only Insert while the deck is empty", async () => {
    const store = createMockStore();
    renderWithProviders(<SpectrumMediaToolArea />, { store });
    expect(screen.getByText("(no tape)")).toBeTruthy();
    // --- The medium is named by its icon, not by a "Tape:" caption
    expect(screen.queryByText(/Tape:/)).toBeNull();
    expect(screen.getByLabelText("Tape").querySelector('[data-icon="cassette-tape"]')).toBeTruthy();
    expect(screen.queryByLabelText("Eject tape (Tape)")).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByLabelText("Insert tape (Tape)"));
    });
    expect(main.selectMediaFile).toHaveBeenCalledWith("tape");
  });

  it("offers Change and Eject for an inserted tape and disk", async () => {
    const store = createMockStore();
    store.dispatch(setMachineConfigAction({ [MC_DISK_SUPPORT]: 2 }));
    store.dispatch(setMediaAction("tape", "/games/manic.tzx"));
    store.dispatch(setMediaAction("diskB", { diskFile: "/disks/b.dsk", writeProtected: true }));
    renderWithProviders(<SpectrumMediaToolArea />, { store });

    expect(screen.getByText("manic.tzx")).toBeTruthy();
    expect(screen.getByText("b.dsk")).toBeTruthy();
    expect(screen.getByTitle("Write-protected")).toBeTruthy();
    expect(screen.getByLabelText("Drive B").querySelector('[data-icon="floppy"]')).toBeTruthy();
    expect(screen.getByLabelText("Drive B").textContent).toBe("B");

    await act(async () => {
      fireEvent.click(screen.getByLabelText("Eject tape (Tape)"));
      fireEvent.click(screen.getByLabelText("Change disk (Drive B)"));
      fireEvent.click(screen.getByLabelText("Insert disk (Drive A)"));
    });
    expect(main.ejectMediaFile).toHaveBeenCalledWith("tape");
    expect(main.selectMediaFile).toHaveBeenCalledWith("diskB");
    expect(main.selectMediaFile).toHaveBeenCalledWith("diskA");
  });

  it("shows the C64's Datasette first, then drive 8 with its LED and track, and routes its buttons as disk A", async () => {
    const store = createMockStore();
    store.dispatch(setMachineTypeAction(MI_C64));
    store.dispatch(setMediaAction("diskA", { diskFile: "/disks/game.d64" }));
    store.dispatch(setDriveStatusAction(encodeCbmDriveStatus({ attached: true, motor: true, led: true, halfTrack: 34 })));
    renderWithProviders(<SpectrumMediaToolArea />, { store });

    // --- The Datasette's card, empty: no lamp, no counter
    expect(screen.getByText("(no tape)")).toBeTruthy();
    expect(screen.queryByLabelText("The Datasette's motor is stopped")).toBeNull();
    expect(screen.getByText("game.d64")).toBeTruthy();
    expect(screen.getByText("T18")).toBeTruthy();
    expect(screen.getByLabelText("Activity LED: lit")).toBeTruthy();
    expect(screen.getByTitle("Drive 8: the motor is running")).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByLabelText("Eject disk (Drive 8)"));
    });
    expect(main.ejectMediaFile).toHaveBeenCalledWith("diskA");

    act(() => {
      store.dispatch(setDriveStatusAction(encodeCbmDriveStatus({ attached: true, motor: false, led: false, halfTrack: 35 })));
    });
    expect(screen.getByText("T18.5")).toBeTruthy();
    expect(screen.getByLabelText("Activity LED: off")).toBeTruthy();
  });

  it("shows the C64's tape with its motor lamp and counter, and routes its eject as the tape's", async () => {
    const store = createMockStore();
    store.dispatch(setMachineTypeAction(MI_C64));
    store.dispatch(setMediaAction("tape", "/tapes/game.tap"));
    store.dispatch(
      setTapeStatusAction(encodeCbmTapeStatus({ held: true, motor: true, recording: false, seconds: 65, totalSeconds: 190 }))
    );
    renderWithProviders(<SpectrumMediaToolArea />, { store });

    expect(screen.getByText("game.tap")).toBeTruthy();
    expect(screen.getByText("1:05 / 3:10")).toBeTruthy();
    // --- The running motor lights the cassette icon and the lamp (the drive LED's lit style)
    const running = screen.getAllByLabelText("The Datasette's motor is running");
    expect(running.some((element) => /ledOn/.test(element.className))).toBe(true);
    await act(async () => {
      fireEvent.click(screen.getByLabelText("Eject tape (Datasette)"));
    });
    expect(main.ejectMediaFile).toHaveBeenCalledWith("tape");

    // --- PLAY held, the motor stopped: the lamp stays, dark
    act(() => {
      store.dispatch(
        setTapeStatusAction(encodeCbmTapeStatus({ held: true, motor: false, recording: false, seconds: 66, totalSeconds: 190 }))
      );
    });
    expect(screen.getByLabelText("The Datasette's motor is stopped")).toBeTruthy();
    expect(screen.getByText("1:06 / 3:10")).toBeTruthy();
  });
});

