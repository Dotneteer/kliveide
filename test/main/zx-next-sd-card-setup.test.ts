import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/*
 * Setting up a ZX Spectrum Next when the emulator switches to it: the gate first (its distribution is on this
 * computer, or the download dialog opens), then its SD card, which is a copy of the distribution's image.
 * Declining the download declines the machine change. A card chosen earlier and deleted since falls back to
 * the model's own.
 */

const home = { dir: "" };
const state: { media: Record<string, any>; emulatorState: Record<string, any>; ideViewOptions?: any } = {
  media: {},
  emulatorState: {}
};
const showMessageBox = vi.fn();
const logEmuEvent = vi.fn();
const displayDialog = vi.fn();
const checkCard = vi.fn();
const onDispatch = vi.fn();
const showItemInFolder = vi.fn();
const focusEmuWindow = vi.fn();

vi.mock("electron", () => ({
  app: { getPath: () => os.tmpdir(), isPackaged: false },
  shell: { showItemInFolder: (...args: any[]) => showItemInFolder(...args) },
  dialog: { showMessageBox: (...args: any[]) => showMessageBox(...args), showOpenDialog: vi.fn(async () => ({ canceled: true, filePaths: [] })) },
  BrowserWindow: class {
    static getFocusedWindow = () => ({ id: 1 });
    static getAllWindows = () => [{ id: 1 }];
  }
}));
vi.mock("@main/main-store", () => ({
  mainStore: {
    getState: () => state,
    dispatch: (action: any) => {
      if (action?.type === "SET_MEDIA") state.media[action.payload.id] = action.payload.value;
      onDispatch(action);
    }
  }
}));
vi.mock("@main/portable", () => ({ getKliveHomeBase: () => home.dir }));
vi.mock("@main/projects", () => ({ saveKliveProject: vi.fn() }));
vi.mock("@main/registeredMachines", () => ({ logEmuEvent: (...args: any[]) => logEmuEvent(...args), setMachineType: vi.fn() }));
vi.mock("@main/settings-utils", () => ({
  appSettings: {},
  saveAppSettings: vi.fn(),
  getSettingValue: vi.fn(),
  setSettingValue: vi.fn()
}));
vi.mock("@messaging/MainToEmuMessenger", () => ({ getEmuApi: () => ({ displayDialog }) }));
vi.mock("@messaging/MainToIdeMessenger", () => ({ getIdeApi: vi.fn() }));
vi.mock("@main/index", () => ({ focusEmuWindow: () => focusEmuWindow() }));
// --- The stand-in images hold no ROMs: one is ready when it is there
vi.mock("@main/next-distro/distributionRoms", async (original) => {
  const { NextDistroError } = await import("@main/next-distro/distroError");
  const fs = await import("node:fs");
  return {
    ...(await original<object>()),
    romsOfImage: (image: string) => {
      if (!fs.existsSync(image)) throw new NextDistroError("missing", image);
      if (fs.statSync(image).size < 100) throw new NextDistroError("damaged", image);
      return new Map();
    }
  };
});
// --- The stand-in cards are not real cards: the boot check passes unless a test says otherwise
vi.mock("@main/next-sd/checkNextSdCard", () => ({ checkNextSdCard: (...args: any[]) => checkCard(...args) }));

import { MEDIA_DIVMMC_SD_CARD, MEDIA_SD_CARD, SD_CARD_DIVMMC } from "@common/structs/project-const";
import { NEXT_DISTRO_DIALOG } from "@common/messaging/dialog-ids";
import { NEXT_ROM_SETS, type NextRomSetId } from "@common/zxnext/romSets";
import { nextProfileOf, romSetOf } from "@emu/machines/zxNext/nextProfiles";
import {
  activeSdCardFile,
  activeSdCardSlot,
  defaultSdCardOf,
  ensureNextSdCardFor,
  nextSdCardFileFor,
  getSdCardDevice,
  initializeZxSpectrumNext,
  setSelectedSdCardFile,
  setupZxSpectrumNext,
  brokenCardName,
  sdCardMenuRenderer
} from "@main/machine-menus/zx-next-menus";
import { defaultDistroFolder } from "@main/next-distro/nextDistributions";
import { splitSavedSdCardSlots } from "@main/next-sd/sdCardSlots";
import {
  ensureNextDistribution,
  ensureNextRomSet,
  nextModelsNeedingDownload,
  noteDeclinedAtStartup,
  readyNextModel,
  wasDeclinedAtStartup
} from "@main/next-distro/nextModelGate";

const imageOf = (setId: string) => path.join(defaultDistroFolder(), `${setId}.cim`);

/** A stand-in for a model's distribution, read-only as the real image is: setup copies it, it never parses it */
function installBaseImage(modelId: string): string {
  const file = imageOf(romSetOf(nextProfileOf(modelId)).id);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, new Uint8Array(4096).fill(0x5a), { mode: 0o444 });
  return file;
}

const workingCopy = (modelId: string) => defaultSdCardOf(modelId).workingCopy;

describe("setting up a Next model's SD card", () => {
  beforeEach(() => {
    home.dir = fs.mkdtempSync(path.join(os.tmpdir(), "klive-next-sd-setup-"));
    state.media = {};
    state.emulatorState = {};
    showMessageBox.mockReset();
    logEmuEvent.mockReset();
    displayDialog.mockReset();
    checkCard.mockReset().mockImplementation((file: string) => ({ status: "ok", file }));
  });

  afterEach(() => {
    fs.rmSync(home.dir, { recursive: true, force: true });
  });

  it("makes a working copy that can be written to, with no message box and no partial file", async () => {
    installBaseImage("ks3-30303");
    expect(await setupZxSpectrumNext("ks3-30303")).toBeUndefined();
    expect(fs.existsSync(workingCopy("ks3-30303"))).toBe(true);
    expect(fs.statSync(workingCopy("ks3-30303")).mode & 0o200).not.toBe(0);
    expect(fs.existsSync(`${workingCopy("ks3-30303")}.partial`)).toBe(false);
    expect(showMessageBox).not.toHaveBeenCalled();
    expect(state.media[MEDIA_SD_CARD]).toBe(defaultSdCardOf("ks3-30303").workingCopy);
  });

  it("says so when the working copy cannot be made, and declines", async () => {
    installBaseImage("ks3-30303");
    // --- A folder in the card's place: the copy cannot be renamed onto it
    fs.mkdirSync(path.join(workingCopy("ks3-30303"), "in-the-way"), { recursive: true });
    showMessageBox.mockResolvedValue({ response: 0 });
    expect(await setupZxSpectrumNext("ks3-30303")).toBe(false);
    expect(showMessageBox.mock.calls[0][1].message).toBe("The SD card of the ZX Spectrum Next (KS3, core 3.03.03) could not be made.");
    expect(fs.existsSync(`${workingCopy("ks3-30303")}.partial`)).toBe(false);
    expect(logEmuEvent.mock.calls.map(([text]) => text).join("\n")).toContain("could not be made from");
  });

  it("offers the download when the distribution is not here, and goes on once it is", async () => {
    displayDialog.mockImplementation(async () => {
      // --- The dialog downloads the distribution: here it is "installed" by the test
      installBaseImage("ks2-30204");
      return "ready";
    });
    expect(await setupZxSpectrumNext("ks2-30204")).toBeUndefined();
    const [dialogId, data] = displayDialog.mock.calls[0];
    expect(dialogId).toBe(NEXT_DISTRO_DIALOG);
    expect(data).toMatchObject({
      modelId: "ks2-30204",
      modelName: "ZX Spectrum Next (KS2, core 3.02.04)",
      setId: "nextzxos-2.10",
      nextZxOs: NEXT_ROM_SETS["nextzxos-2.10"].nextZxOs,
      folder: defaultDistroFolder(),
      defaultFolder: defaultDistroFolder(),
      url: expect.stringMatching(/^https:\/\/gitlab\.com\/thesmog358\/tbblue\/-\/archive\/[0-9a-f]{40}\//)
    });
    expect(data.damagedImage).toBeUndefined();
    expect(focusEmuWindow).toHaveBeenCalled();
    expect(fs.existsSync(workingCopy("ks2-30204"))).toBe(true);
    expect(state.media[MEDIA_SD_CARD]).toBe(defaultSdCardOf("ks2-30204").workingCopy);
  });

  it("declines the machine change when the user does not download it", async () => {
    displayDialog.mockResolvedValue("declined");
    expect(await setupZxSpectrumNext("ks2-30204")).toBe(false);
    expect(fs.existsSync(workingCopy("ks2-30204"))).toBe(false);
    expect(state.media[MEDIA_SD_CARD]).toBeUndefined();
    expect(logEmuEvent.mock.calls.map(([text]) => text).join("\n")).toContain("is not on this computer");
  });

  // --- Loading a state saved on a Next from another machine: the card that model boots from
  it("names the card a model boots from, whatever machine runs: its own, not another model's", () => {
    state.emulatorState = { machineId: "sp48" };
    expect(nextSdCardFileFor("ks2-30204")).toBe(workingCopy("ks2-30204"));
    fs.mkdirSync(path.dirname(workingCopy("ks3-30303")), { recursive: true });
    fs.writeFileSync(workingCopy("ks3-30303"), new Uint8Array(16));
    state.media[MEDIA_SD_CARD] = workingCopy("ks3-30303");
    expect(nextSdCardFileFor("ks2-30204")).toBe(workingCopy("ks2-30204"));
    const mine = path.join(home.dir, "mine.cim");
    fs.writeFileSync(mine, new Uint8Array(16));
    state.media[MEDIA_SD_CARD] = mine;
    expect(nextSdCardFileFor("ks2-30204")).toBe(mine);
  });

  it("makes sure that card is here, offering its download", async () => {
    displayDialog.mockResolvedValue("declined");
    expect(await ensureNextSdCardFor("ks2-30204")).toBe(false);
    expect(displayDialog).toHaveBeenCalledTimes(1);
    installBaseImage("ks3-30303");
    expect(await ensureNextSdCardFor("ks3-30303")).toBe(true);
    expect(fs.existsSync(workingCopy("ks3-30303"))).toBe(true);
    expect(displayDialog).toHaveBeenCalledTimes(1);
  });

  it("shows no dialog for a model whose card is here", async () => {
    installBaseImage("ks3-30303");
    expect(await setupZxSpectrumNext("ks3-30303")).toBeUndefined();
    expect(displayDialog).not.toHaveBeenCalled();
  });

  it("asks an updating user once, and leaves the card they have as it is (D7)", async () => {
    fs.mkdirSync(path.dirname(workingCopy("ks2-30204")), { recursive: true });
    fs.writeFileSync(workingCopy("ks2-30204"), new Uint8Array(512).fill(7));
    displayDialog.mockResolvedValueOnce("declined");
    expect(await setupZxSpectrumNext("ks2-30204")).toBe(false);
    displayDialog.mockImplementation(async () => (installBaseImage("ks2-30204"), "ready"));
    expect(await setupZxSpectrumNext("ks2-30204")).toBeUndefined();
    expect(await setupZxSpectrumNext("ks2-30204")).toBeUndefined();
    expect(displayDialog).toHaveBeenCalledTimes(2);
    expect(new Uint8Array(fs.readFileSync(workingCopy("ks2-30204")))).toEqual(new Uint8Array(512).fill(7));
  });

  it("needs the distribution for a user's own card too", async () => {
    const own = path.join(home.dir, "own.cim");
    fs.writeFileSync(own, new Uint8Array(512));
    state.media[MEDIA_SD_CARD] = own;
    displayDialog.mockResolvedValue("declined");
    expect(await setupZxSpectrumNext("ks3-30303")).toBe(false);
    expect(displayDialog).toHaveBeenCalledTimes(1);
    expect(state.media[MEDIA_SD_CARD]).toBe(own);
  });

  it("opens the dialog again for an image that was moved away, and names a damaged one", async () => {
    const image = installBaseImage("ks3-30303");
    expect(await setupZxSpectrumNext("ks3-30303")).toBeUndefined();
    displayDialog.mockResolvedValue("declined");
    fs.rmSync(image, { force: true });
    expect(await setupZxSpectrumNext("ks3-30303")).toBe(false);
    fs.writeFileSync(image, "cut short");
    expect(await setupZxSpectrumNext("ks3-30303")).toBe(false);
    expect(displayDialog.mock.calls.map(([, data]) => data.damagedImage)).toEqual([undefined, image]);
  });

  it("does not believe a dialog that says ready when nothing is there", async () => {
    displayDialog.mockResolvedValue("ready");
    expect(await setupZxSpectrumNext("ks3-30303")).toBe(false);
  });

  it("falls back to the model's own card when the image chosen earlier is gone", async () => {
    installBaseImage("ks3-30303");
    state.media[MEDIA_SD_CARD] = path.join(home.dir, "moved-away.cim");
    expect(await setupZxSpectrumNext("ks3-30303")).toBeUndefined();
    expect(state.media[MEDIA_SD_CARD]).toBe(defaultSdCardOf("ks3-30303").workingCopy);
    expect(showMessageBox).not.toHaveBeenCalled();
    expect(logEmuEvent.mock.calls.map(([text]) => text).join("\n")).toContain("moved-away.cim; using the default card");
  });

  it("keeps an image chosen earlier that still exists", async () => {
    installBaseImage("ks3-30303");
    const own = path.join(home.dir, "own.cim");
    fs.writeFileSync(own, new Uint8Array(512));
    state.media[MEDIA_SD_CARD] = own;
    await setupZxSpectrumNext("ks3-30303");
    expect(state.media[MEDIA_SD_CARD]).toBe(own);
  });
});

describe("the check before a Next boots", () => {
  beforeEach(() => {
    home.dir = fs.mkdtempSync(path.join(os.tmpdir(), "klive-next-sd-check-"));
    state.media = {};
    state.emulatorState = {};
    showMessageBox.mockReset();
    logEmuEvent.mockReset();
    displayDialog.mockReset();
    checkCard.mockReset();
  });

  afterEach(() => {
    fs.rmSync(home.dir, { recursive: true, force: true });
  });

  const brokenOnce = () =>
    checkCard
      .mockImplementationOnce((file: string) => ({ status: "noPartition", file, message: "no MBR" }))
      .mockImplementation((file: string) => ({ status: "ok", file }));

  it("says what is wrong, and resets a broken working copy, keeping the old one aside (D-9)", async () => {
    installBaseImage("ks3-30303");
    const own = workingCopy("ks3-30303");
    fs.mkdirSync(path.dirname(own), { recursive: true });
    fs.writeFileSync(own, new Uint8Array(512).fill(7));
    brokenOnce();
    showMessageBox.mockResolvedValue({ response: 0 });
    expect(await setupZxSpectrumNext("ks3-30303")).toBeUndefined();
    const [, options] = showMessageBox.mock.calls[0];
    expect(options.message).toBe("The ZX Spectrum Next (KS3, core 3.03.03) may not boot from its SD card.");
    expect(options.detail).toContain("has no FAT16 or FAT32 partition");
    expect(options.buttons).toEqual(["Reset to the Default Card", "Select an Image...", "Continue Anyway"]);
    const aside = fs.readdirSync(path.dirname(own)).filter((name) => name.includes(".broken-"));
    expect(aside).toHaveLength(1);
    expect(new Uint8Array(fs.readFileSync(path.join(path.dirname(own), aside[0])))).toEqual(new Uint8Array(512).fill(7));
    expect(new Uint8Array(fs.readFileSync(own))).toEqual(new Uint8Array(4096).fill(0x5a));
    expect(state.media[MEDIA_SD_CARD]).toBe(own);
  });

  it("puts the broken card back when a new one cannot be made", async () => {
    const image = installBaseImage("ks2-30204");
    const own = workingCopy("ks2-30204");
    fs.mkdirSync(path.dirname(own), { recursive: true });
    fs.writeFileSync(own, new Uint8Array(512).fill(7));
    brokenOnce();
    showMessageBox.mockImplementation(async () => (fs.rmSync(image, { force: true }), { response: 0 }));
    expect(await setupZxSpectrumNext("ks2-30204")).toBe(false);
    expect(new Uint8Array(fs.readFileSync(own))).toEqual(new Uint8Array(512).fill(7));
    expect(fs.readdirSync(path.dirname(own)).filter((name) => name.includes(".broken-"))).toEqual([]);
  });

  it("boots the card as it is on Continue Anyway", async () => {
    installBaseImage("ks3-30303");
    brokenOnce();
    showMessageBox.mockResolvedValue({ response: 2 });
    expect(await setupZxSpectrumNext("ks3-30303")).toBeUndefined();
    expect(state.media[MEDIA_SD_CARD]).toBe(workingCopy("ks3-30303"));
    expect(fs.readdirSync(path.dirname(workingCopy("ks3-30303"))).filter((name) => name.includes(".broken-"))).toEqual([]);
  });

  it("offers the model's own card for an image the user picked", async () => {
    installBaseImage("ks3-30303");
    const picked = path.join(home.dir, "picked.cim");
    fs.writeFileSync(picked, new Uint8Array(512));
    state.media[MEDIA_SD_CARD] = picked;
    checkCard
      .mockImplementationOnce((file: string) => ({ status: "wrongRelease", file, expected: "nextzxos-26.11", found: "nextzxos-2.08" }))
      .mockImplementation((file: string) => ({ status: "ok", file }));
    showMessageBox.mockResolvedValue({ response: 0 });
    await setupZxSpectrumNext("ks3-30303");
    expect(showMessageBox.mock.calls[0][1].buttons[0]).toBe("Use the Default Card");
    expect(showMessageBox.mock.calls[0][1].detail).toContain("another NextZXOS release");
    expect(state.media[MEDIA_SD_CARD]).toBe(workingCopy("ks3-30303"));
    expect(fs.existsSync(picked)).toBe(true);
  });

  it("names the card kept aside by the time it was replaced", () => {
    expect(brokenCardName("/home/me/Klive/ks3-30303.cim", new Date(2026, 10, 17, 15, 3, 9))).toBe(
      path.join("/home/me/Klive", "ks3-30303.broken-20261117-150309.cim")
    );
  });
});

describe("the gate", () => {
  beforeEach(() => {
    home.dir = fs.mkdtempSync(path.join(os.tmpdir(), "klive-next-gate-"));
    state.media = {};
    state.emulatorState = {};
    displayDialog.mockReset();
  });
  afterEach(() => fs.rmSync(home.dir, { recursive: true, force: true }));

  it("asks once when two changes need the same set at the same time", async () => {
    let answer!: (result: string) => void;
    displayDialog.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    // --- The two 3.03.03 models share one download
    const both = Promise.all([ensureNextDistribution("ks3-30303"), ensureNextDistribution("ks2-30303")]);
    await vi.waitFor(() => expect(displayDialog).toHaveBeenCalled());
    installBaseImage("ks3-30303");
    answer("ready");
    expect(await both).toEqual([true, true]);
    expect(displayDialog).toHaveBeenCalledTimes(1);
  });

  it("is a no when the dialog cannot be shown", async () => {
    displayDialog.mockRejectedValue(new Error("no window"));
    vi.spyOn(console, "error").mockImplementationOnce(() => undefined);
    expect(await ensureNextDistribution("ks3-30303")).toBe(false);
  });

  it("offers a ROM set's download for a model that uses it", async () => {
    displayDialog.mockResolvedValue("declined");
    for (const setId of Object.keys(NEXT_ROM_SETS) as NextRomSetId[]) expect(await ensureNextRomSet(setId)).toBe(false);
    expect(displayDialog.mock.calls.map(([, data]) => data.setId)).toEqual(Object.keys(NEXT_ROM_SETS));
  });

  it("names the models that need a download, and the one that can stand in", () => {
    expect(Object.keys(nextModelsNeedingDownload())).toHaveLength(4);
    expect(readyNextModel()).toBeUndefined();
    installBaseImage("ks2-30201");
    expect(Object.keys(nextModelsNeedingDownload())).toHaveLength(3);
    expect(readyNextModel()).toBe("ks2-30201");
    installBaseImage("ks3-30303");
    expect(nextModelsNeedingDownload()).toEqual({
      "zxnext/ks2-30204": NEXT_ROM_SETS["nextzxos-2.10"].distribution.approxDownloadSize
    });
    expect(readyNextModel()).toBe("ks3-30303");
  });

  it("does not ask again for the project reopened at startup, but does for the next one", () => {
    const project = path.join(home.dir, "game");
    noteDeclinedAtStartup("ks3-30303", project);
    expect(wasDeclinedAtStartup(project, "zxnext", "ks2-30303")).toBe(true);
    expect(wasDeclinedAtStartup(project, "zxnext", "ks2-30303")).toBe(false);
    // --- Another project, another machine or another set asks
    noteDeclinedAtStartup("ks3-30303", project);
    expect(wasDeclinedAtStartup(`${project}2`, "zxnext", "ks3-30303")).toBe(false);
    noteDeclinedAtStartup("ks3-30303", project);
    expect(wasDeclinedAtStartup(project, "sp48", undefined)).toBe(false);
    noteDeclinedAtStartup("ks3-30303", project);
    expect(wasDeclinedAtStartup(project, "zxnext", "ks2-30204")).toBe(false);
    noteDeclinedAtStartup("ks3-30303", undefined);
    expect(wasDeclinedAtStartup(project, "zxnext", "ks3-30303")).toBe(false);
  });
});

describe("Machine › SD Card › System/Next Downloads", () => {
  beforeEach(() => {
    home.dir = fs.mkdtempSync(path.join(os.tmpdir(), "klive-next-sd-menu-"));
    state.media = {};
    state.emulatorState = { modelId: "ks2-30204" };
    showMessageBox.mockReset();
    logEmuEvent.mockReset();
    onDispatch.mockReset();
  });
  afterEach(() => fs.rmSync(home.dir, { recursive: true, force: true }));

  const submenu = () =>
    (sdCardMenuRenderer({ emuWindow: { id: 1 } } as any, undefined as any) as any[]).find((i) => i.id === "next_distributions")
      .submenu as any[];
  const item = (id: string) => submenu().flatMap((i) => [i, ...(i.submenu ?? [])]).find((i) => i.id === id);
  const oldCard = (setId: string) => path.join(home.dir, "Klive", "next-sd", `${setId}.cim.gz`);

  it("says so when nothing is downloaded", () => {
    expect(submenu()).toEqual([expect.objectContaining({ label: "No Downloads", enabled: false })]);
  });

  it("lists each release with its size and place, and keeps the one the running model needs", async () => {
    installBaseImage("ks2-30201");
    installBaseImage("ks2-30204");
    expect(submenu().map((i) => i.label)).toEqual(["NextZXOS 2.08 (0.0 MB)", "NextZXOS 2.10 (0.0 MB)"]);
    expect(item("next_distribution_path_nextzxos-2.08").label).toBe(imageOf("nextzxos-2.08"));
    expect(item("delete_next_distribution_nextzxos-2.08").enabled).toBe(true);
    expect(item("delete_next_distribution_nextzxos-2.10").enabled).toBe(false);
    await item("show_next_distribution_nextzxos-2.10").click();
    expect(showItemInFolder).toHaveBeenCalledWith(imageOf("nextzxos-2.10"));
  });

  it("deletes one only when the user says yes, and the menu is rebuilt without it", async () => {
    const image = installBaseImage("ks2-30201");
    showMessageBox.mockResolvedValueOnce({ response: 1 });
    await item("delete_next_distribution_nextzxos-2.08").click();
    expect(fs.existsSync(image)).toBe(true);
    // --- What the menu would be rebuilt to at each state change during the click
    const menus: string[][] = [];
    onDispatch.mockImplementation(() => menus.push(submenu().map((i) => i.label)));
    showMessageBox.mockResolvedValueOnce({ response: 0 });
    await item("delete_next_distribution_nextzxos-2.08").click();
    expect(showMessageBox.mock.calls[1][1].message).toContain(image);
    expect(fs.existsSync(image)).toBe(false);
    expect(menus.at(-1)).toEqual(["No Downloads"]);
  });

  it("offers to delete the cards an earlier Klive downloaded, and only those", async () => {
    expect(item("delete_old_sd_cards")).toBeUndefined();
    const other = path.join(home.dir, "Klive", "next-sd", "mine.cim");
    for (const file of [oldCard("nextzxos-2.08"), other]) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, new Uint8Array(2_500_000));
    }
    expect(item("delete_old_sd_cards").label).toBe("Delete Old SD Card Downloads (2.5 MB)...");
    showMessageBox.mockResolvedValueOnce({ response: 1 });
    await item("delete_old_sd_cards").click();
    expect(fs.existsSync(oldCard("nextzxos-2.08"))).toBe(true);
    showMessageBox.mockResolvedValueOnce({ response: 0 });
    await item("delete_old_sd_cards").click();
    expect(fs.existsSync(oldCard("nextzxos-2.08"))).toBe(false);
    expect(fs.existsSync(other)).toBe(true);
    expect(item("delete_old_sd_cards")).toBeUndefined();
  });
});

describe("when a Next's working copy is made", () => {
  // --- The registry pulls in the whole main process, so this reads its source: the Next names no
  // --- `initializer`, which `src/main/index.ts` would run for every user at every start
  it("is not at startup: the Next has no machine initializer, only its setup", () => {
    const registry = fs.readFileSync(path.join(__dirname, "../../src/main/machine-menus/machine-menu-registry.ts"), "utf8");
    const next = registry.substring(registry.indexOf("[MI_ZXNEXT]: {"));
    expect(next).toContain("setup: setupZxSpectrumNext");
    expect(next).not.toMatch(/^\s*initializer\s*:/m);
    expect(registry).not.toContain("initializeZxSpectrumNext");
  });
});

describe("the Next's and the DivMMC's SD card slots (D-10)", () => {
  beforeEach(() => {
    home.dir = fs.mkdtempSync(path.join(os.tmpdir(), "klive-sd-slots-"));
    state.media = {};
    state.emulatorState = {};
  });
  afterEach(() => {
    fs.rmSync(home.dir, { recursive: true, force: true });
  });

  it("a Next reads its own slot, or its model's working copy", () => {
    state.emulatorState = { machineId: "zxnext", modelId: "ks3-30303" };
    state.media = { [MEDIA_DIVMMC_SD_CARD]: "/cards/esxdos.img" };
    expect(activeSdCardSlot()).toBe(MEDIA_SD_CARD);
    expect(activeSdCardFile()).toBe(defaultSdCardOf("ks3-30303").workingCopy);
    state.media[MEDIA_SD_CARD] = "/cards/mine.cim";
    expect(activeSdCardFile()).toBe("/cards/mine.cim");
  });

  it("a DivMMC machine reads the DivMMC's slot, never the Next's card", () => {
    state.emulatorState = { machineId: "sp48", modelId: "pal" };
    state.media = { [MEDIA_SD_CARD]: "/cards/mine.cim" };
    expect(activeSdCardSlot()).toBe(MEDIA_DIVMMC_SD_CARD);
    expect(activeSdCardFile()).toBeUndefined();
    state.media[MEDIA_DIVMMC_SD_CARD] = "/cards/esxdos.img";
    expect(activeSdCardFile()).toBe("/cards/esxdos.img");
  });

  it("a DivMMC with no card is an empty slot of no sectors", () => {
    // --- The machine names its card: the store may still name the previous machine while a new one
    // --- is set up and asks for its card's size
    state.emulatorState = { machineId: "zxnext", modelId: "ks3-30303" };
    state.media = { [MEDIA_SD_CARD]: "/cards/mine.cim" };
    const device = getSdCardDevice(SD_CARD_DIVMMC);
    expect(device.totalSectors).toBe(0);
    expect(() => device.writeSector(0, new Uint8Array(512))).toThrow();
  });

  it("a DivMMC reads its own card and a Next its own, whichever machine the store names", () => {
    const img = path.join(home.dir, "esxdos.img");
    fs.writeFileSync(img, new Uint8Array(4 * 512).fill(0x11));
    state.emulatorState = { machineId: "sp48", modelId: "pal" };
    state.media = { [MEDIA_DIVMMC_SD_CARD]: img };
    expect(getSdCardDevice(SD_CARD_DIVMMC).totalSectors).toBe(4);
    expect(getSdCardDevice(SD_CARD_DIVMMC).readSector(0)[0]).toBe(0x11);
    // --- Card 0 is the Next's: its model's working copy, not the DivMMC's image
    expect(() => getSdCardDevice(0)).toThrow(/ks2\.cim/);
  });

  it("a DivMMC image goes into the DivMMC's slot", async () => {
    await setSelectedSdCardFile("/cards/esxdos.img", MEDIA_DIVMMC_SD_CARD);
    expect(state.media).toEqual({ [MEDIA_DIVMMC_SD_CARD]: "/cards/esxdos.img" });
  });

  describe("splitting settings saved before the DivMMC's slot", () => {
    it("keeps the card a Next saved", () => {
      const media = { [MEDIA_SD_CARD]: "/cards/mine.cim" };
      expect(splitSavedSdCardSlots(media, "zxnext")).toBe(media);
    });

    it("moves another machine's card to the DivMMC's slot, whatever its extension", () => {
      expect(splitSavedSdCardSlots({ [MEDIA_SD_CARD]: "/cards/esxdos.cim", tape: "t.tap" }, "spp3e")).toEqual({
        tape: "t.tap",
        [MEDIA_DIVMMC_SD_CARD]: "/cards/esxdos.cim"
      });
    });

    it("keeps a DivMMC card already in its own slot", () => {
      expect(
        splitSavedSdCardSlots({ [MEDIA_SD_CARD]: "/old.img", [MEDIA_DIVMMC_SD_CARD]: "/new.img" }, "sp48")
      ).toEqual({ [MEDIA_DIVMMC_SD_CARD]: "/new.img" });
    });

    it("leaves media without a card alone", () => {
      expect(splitSavedSdCardSlots(undefined, "sp48")).toBeUndefined();
      const media = { tape: "t.tap" };
      expect(splitSavedSdCardSlots(media, "sp48")).toBe(media);
    });
  });
});
