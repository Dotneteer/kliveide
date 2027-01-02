import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { NextDistroDialogData } from "@common/zxnext/nextDistribution";
import { NextDistroDialog } from "@renderer/appEmu/dialogs/nextDistro/NextDistroDialog";

import { fireEvent, renderWithProviders, screen, waitFor } from "../../react-test-utils";

/**
 * The container's seams only: MainApi reaching the ports, the buttons reaching the controller, and
 * StrictMode's setup -> cleanup -> setup leaving a live dialog (MVC trap 1). The decisions are covered
 * without a DOM in NextDistroController.test.ts.
 */

const mainApiMock = vi.hoisted(() => ({
  startNextDistro: vi.fn(async () => undefined),
  getNextDistroStatus: vi.fn(async () => ({ state: "done" })),
  cancelNextDistro: vi.fn(async () => undefined),
  pickNextDistroFolder: vi.fn(async () => "/big/disk"),
  pickNextDistroCopy: vi.fn(async () => "/downloads/tbblue.zip"),
  showNextLicense: vi.fn(async () => undefined)
}));

vi.mock("@renderer/core/MainApi", () => ({ useMainApi: () => mainApiMock }));

const DATA: NextDistroDialogData = {
  modelId: "ks2-30204",
  modelName: "ZX Spectrum Next (KS2, core 3.02.04)",
  setId: "nextzxos-2.10",
  nextZxOs: "2.10",
  downloadSize: 72_748_703,
  spaceNeeded: 333_450_911,
  folder: "/home/me/Klive/next-distro",
  defaultFolder: "/home/me/Klive/next-distro",
  url: "https://gitlab.com/x.tar.gz"
};

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("NextDistroDialog wiring", () => {
  beforeEach(() => vi.clearAllMocks());

  it("downloads into the browsed folder and closes as ready, under StrictMode", async () => {
    const onClose = vi.fn();
    renderWithProviders(
      <StrictMode>
        <NextDistroDialog data={DATA} onClose={onClose} />
      </StrictMode>
    );
    expect(screen.getByText(/comes from SpecNext Ltd under the Next License/)).toBeInTheDocument();
    click("Show License");
    await waitFor(() => expect(mainApiMock.showNextLicense).toHaveBeenCalled());
    click("Change...");
    await waitFor(() => expect(screen.getByTestId("next-distro-folder")).toHaveTextContent("/big/disk"));
    click("Download");
    await waitFor(() => expect(onClose).toHaveBeenCalledWith("ready"));
    expect(mainApiMock.startNextDistro).toHaveBeenCalledWith("ks2-30204", "/big/disk", undefined);
  });

  it("uses a downloaded copy from the secondary button", async () => {
    const onClose = vi.fn();
    renderWithProviders(<NextDistroDialog data={DATA} onClose={onClose} />);
    click("Use a Copy...");
    await waitFor(() => expect(onClose).toHaveBeenCalledWith("ready"));
    expect(mainApiMock.startNextDistro).toHaveBeenCalledWith("ks2-30204", DATA.folder, "/downloads/tbblue.zip");
  });

  it("closes as declined from Cancel", async () => {
    const onClose = vi.fn();
    renderWithProviders(<NextDistroDialog data={DATA} onClose={onClose} />);
    click("Cancel");
    await waitFor(() => expect(onClose).toHaveBeenCalledWith("declined"));
  });
});
