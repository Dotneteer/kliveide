import { describe, expect, it, vi } from "vitest";

import type {
  NextDistroDialogData,
  NextDistroErrorKind,
  NextDistroProgress,
  NextDistroStatus
} from "@common/zxnext/nextDistribution";
import { NextDistroController } from "@renderer/appEmu/dialogs/nextDistro/NextDistroController";
import { initialState, reduce, type NextDistroSource } from "@renderer/appEmu/dialogs/nextDistro/NextDistroModel";
import { selectViewModel } from "@renderer/appEmu/dialogs/nextDistro/NextDistroViewModel";

import { harnessFor } from "../../mvc/ControllerHarness";
import { deferred } from "../../mvc/deferred";

/*
 * The ZX Spectrum Next system software dialog, driven through its controller against fake ports: no React,
 * no network.
 */

const DATA: NextDistroDialogData = {
  modelId: "ks3-30303",
  modelName: "ZX Spectrum Next (KS3, core 3.03.03)",
  setId: "nextzxos-26.11",
  nextZxOs: "2.10a",
  downloadSize: 76_556_825,
  spaceNeeded: 353_511_961,
  folder: "/home/me/Klive/next-distro",
  defaultFolder: "/home/me/Klive/next-distro",
  url: "https://gitlab.com/x.tar.gz"
};

function openDialog(options: { statuses?: NextDistroStatus[]; data?: Partial<NextDistroDialogData> } = {}) {
  const statuses = [...(options.statuses ?? [{ state: "done" } as NextDistroStatus])];
  let time = 0;
  const ports = {
    service: {
      start: vi.fn(async () => undefined),
      status: vi.fn(async () => (statuses.length > 1 ? statuses.shift()! : statuses[0])),
      cancel: vi.fn(async () => undefined),
      pickFolder: vi.fn(async () => "/big/disk" as string | undefined),
      pickCopy: vi.fn(async () => "/downloads/tbblue.zip" as string | undefined),
      showLicense: vi.fn(async () => undefined)
    },
    clipboard: { writeText: vi.fn(async () => undefined) },
    clock: { now: () => time, wait: vi.fn(async (ms: number) => void (time += ms)) },
    close: { close: vi.fn() }
  };
  return harnessFor(new NextDistroController(ports, { ...DATA, ...options.data }), { ports });
}

describe("the offer", () => {
  it("names the model, the release, the sizes and the folder", () => {
    const { vm } = openDialog();
    expect(vm.intro).toContain("The ZX Spectrum Next (KS3, core 3.03.03) needs System/Next with NextZXOS 2.10a");
    expect(vm.intro).toContain("about 77 MB and takes 354 MB on the disk");
    expect(vm.folder).toEqual({ path: DATA.folder, canUseDefault: false });
    expect(vm.progress).toBeUndefined();
    expect(vm.primary).toEqual({ label: "Download", enabled: true });
    expect(vm.damaged).toBeUndefined();
  });

  it("names an image that cannot be used", () => {
    expect(openDialog({ data: { damagedImage: "/x/nextzxos-26.11.cim" } }).vm.damaged).toContain("/x/nextzxos-26.11.cim");
  });

  it("closes as declined, starting nothing", async () => {
    const h = openDialog();
    await h.dispatch({ type: "closeRequested" });
    expect(h.ports.close.close).toHaveBeenCalledWith("declined");
    expect(h.ports.service.start).not.toHaveBeenCalled();
    expect(h.ports.service.cancel).not.toHaveBeenCalled();
  });

  it("takes another folder, and goes back to the default", async () => {
    const h = openDialog();
    await h.dispatch({ type: "browseRequested" });
    expect(h.ports.service.pickFolder).toHaveBeenCalledWith(DATA.folder);
    expect(h.vm.folder).toEqual({ path: "/big/disk", canUseDefault: true });
    h.ports.service.pickFolder.mockResolvedValueOnce(undefined);
    await h.dispatch({ type: "browseRequested" });
    expect(h.vm.folder?.path).toBe("/big/disk");
    await h.dispatch({ type: "defaultFolderRequested" });
    expect(h.vm.folder?.path).toBe(DATA.defaultFolder);
  });

  it("opens the license, and offers the address once the download failed", async () => {
    const h = openDialog({ statuses: [{ state: "failed", error: { kind: "network", message: "gone" } }] });
    await h.dispatch({ type: "licenseRequested" });
    await h.dispatch({ type: "downloadRequested" });
    expect(h.vm.error?.copyLink).toBe("Copy the download link");
    await h.dispatch({ type: "copyUrlRequested" });
    expect(h.ports.service.showLicense).toHaveBeenCalled();
    expect(h.ports.clipboard.writeText).toHaveBeenCalledWith(DATA.url);
    expect(h.vm.error?.copyLink).toBe("Link copied");
  });
});

describe("the work", () => {
  it("downloads into the chosen folder, shows each step, and closes as ready", async () => {
    const running = (progress: NextDistroProgress): NextDistroStatus => ({ state: "running", progress });
    const h = openDialog({
      statuses: [
        { state: "running" },
        running({ step: "download", done: 38_278_412, total: DATA.downloadSize }),
        running({ step: "image", done: 750, total: 1501 }),
        running({ step: "check", done: 1501, total: 1501 }),
        running({ step: "card", done: 64_000_000, total: 138_477_568 }),
        { state: "done" }
      ]
    });
    await h.dispatch({ type: "browseRequested" });
    const shown: Array<[number, string]> = [];
    h.controller.subscribe(() => {
      if (h.vm.progress) shown.push([h.vm.progress.percent, h.vm.progress.text]);
    });
    await h.dispatch({ type: "downloadRequested" });
    expect(h.ports.service.start).toHaveBeenCalledWith("ks3-30303", "/big/disk", undefined);
    expect(shown).toEqual([
      [0, "Connecting..."],
      [0, "Connecting..."],
      [44, "Downloading: 38.3 of about 77 MB"],
      [91, "Making the image: 750 of 1501 files"],
      [97, "Checking: 1501 of 1501 files"],
      [98, "Making the SD card: 64 of 138 MB"]
    ]);
    expect(h.ports.close.close).toHaveBeenCalledWith("ready");
  });

  it("uses a copy the user has, and nothing when the picker is closed", async () => {
    const h = openDialog();
    h.ports.service.pickCopy.mockResolvedValueOnce(undefined);
    await h.dispatch({ type: "copyRequested" });
    expect(h.ports.service.start).not.toHaveBeenCalled();
    await h.dispatch({ type: "copyRequested" });
    expect(h.ports.service.start).toHaveBeenCalledWith("ks3-30303", DATA.folder, "/downloads/tbblue.zip");
    expect(h.ports.close.close).toHaveBeenCalledWith("ready");
  });

  it("starts once, and is stopped by Cancel", async () => {
    const poll = deferred<NextDistroStatus>();
    const h = openDialog();
    h.ports.service.status.mockImplementationOnce(() => poll.promise);
    void h.send({ type: "downloadRequested" });
    await vi.waitFor(() => expect(h.ports.service.status).toHaveBeenCalled());
    expect([h.vm.primary.enabled, h.vm.secondary.visible, h.vm.folder]).toEqual([false, false, undefined]);
    await h.controller.dispatch({ type: "downloadRequested" });
    await h.controller.dispatch({ type: "browseRequested" });
    expect(h.ports.service.start).toHaveBeenCalledTimes(1);
    expect(h.ports.service.pickFolder).not.toHaveBeenCalled();
    await h.controller.dispatch({ type: "closeRequested" });
    expect(h.ports.service.cancel).toHaveBeenCalledWith("nextzxos-26.11");
    // --- The poll answering late changes nothing
    poll.resolve({ state: "done" });
    await h.settle();
    expect(h.ports.close.close.mock.calls).toEqual([["declined"]]);
  });

  it("shows a failure, and tries again in another folder", async () => {
    const h = openDialog({
      statuses: [{ state: "failed", error: { kind: "noPermission", message: "EACCES" } }]
    });
    await h.dispatch({ type: "downloadRequested" });
    expect(h.vm.error).toEqual({ text: "Klive cannot write to this folder. Choose another one.", detail: "EACCES" });
    expect(h.vm.primary).toEqual({ label: "Try Again", enabled: true });
    expect(h.ports.close.close).not.toHaveBeenCalled();
    await h.dispatch({ type: "browseRequested" });
    h.ports.service.status.mockResolvedValue({ state: "done" });
    await h.dispatch({ type: "downloadRequested" });
    expect(h.ports.service.start).toHaveBeenLastCalledWith("ks3-30303", "/big/disk", undefined);
    expect(h.ports.close.close).toHaveBeenCalledWith("ready");
  });
});

describe("the download's text", () => {
  const TOTAL = 80_000_000;
  /** The view model after polls of [time, bytes] */
  const after = (polls: Array<[number, number | undefined]>) => {
    let state = reduce(initialState(DATA), { type: "started", source: "download", now: 0 });
    for (const [now, done] of polls) {
      const progress = done === undefined ? undefined : ({ step: "download", done, total: TOTAL } as const);
      state = reduce(state, { type: "polled", now, progress });
    }
    return selectViewModel(state).progress!;
  };

  it("has no estimate in the first seconds", () => {
    expect(after([[0, 0], [2000, 4_000_000]]).text).toBe("Downloading: 4.0 of about 80 MB");
  });

  it("then has the speed and the time left", () => {
    expect(after([[0, 0], [4000, 8_000_000]]).text).toBe("Downloading: 8.0 of about 80 MB, 2.0 MB/s, about 40 s left");
    expect(after([[0, 0], [4000, 2_000_000]]).text).toBe("Downloading: 2.0 of about 80 MB, 0.5 MB/s, about 3 min left");
  });

  it("stops at 99% of the step when the download is bigger than thought", () => {
    const progress = after([[0, 0], [4000, 81_000_000]]);
    expect(progress.percent).toBe(89);
    expect(progress.text).toBe("Downloading: 81.0 of about 80 MB, 20.3 MB/s");
  });

  it("says the connection is stalled after 30 seconds without data", () => {
    expect(after([[1000, 5], [30_999, 5]]).text).not.toContain("No data");
    expect(after([[1000, 5], [31_000, 5]]).text).toContain("No data has arrived");
    expect(after([[30_000, undefined]]).text).toContain("No data has arrived");
    expect(after([[1000, 5], [31_000, 5], [31_200, 6]]).text).not.toContain("No data");
  });
});

describe("the failures", () => {
  const text = (kind: NextDistroErrorKind, source: NextDistroSource, detail?: number | string) => {
    const started = reduce(initialState(DATA), { type: "started", source, now: 0 });
    return selectViewModel(reduce(started, { type: "failed", error: { kind, message: "x", detail } })).error!.text;
  };

  it("are each worded", () => {
    expect(text("network", "download")).toContain("could not reach SpecNext's GitLab repository");
    expect(text("http", "download", 503)).toContain("HTTP status 503");
    expect(text("wrongContents", "download")).toContain("not the expected release");
    expect(text("wrongContents", "copy")).toContain("not the complete release with NextZXOS 2.10a");
    expect(text("wrongRelease", "copy", "nextzxos-2.08")).toBe("This is NextZXOS 2.08. This model needs NextZXOS 2.10a.");
    expect(text("noSpace", "download", 276_955_136)).toContain("277 MB are needed");
    expect(text("noSpace", "download")).toBe("The disk is full.");
    expect(text("insideApp", "download")).toContain("an update would delete it");
    expect(text("foreignFile", "download", "/x/a.cim")).toContain("/x/a.cim already exists");
    expect(text("unreadable", "copy")).toContain(".tar.gz, .zip or .cim");
    expect(text("cancelled", "download")).toBe("The download was cancelled.");
    expect(text("failed", "download")).toBe("The work could not be finished.");
  });

  it("offer Download, not Try Again, after a bad copy", () => {
    const started = reduce(initialState(DATA), { type: "started", source: "copy", now: 0 });
    const failed = reduce(started, { type: "failed", error: { kind: "unreadable", message: "x" } });
    expect(selectViewModel(failed).primary.label).toBe("Download");
  });
});
