import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/*
 * Closing the open folder writes the settings at once. It used to change only the store, so the
 * settings file kept naming the closed folder until a clean quit; an exit that skipped the quit
 * handlers (a crash, a force quit, a development run stopped from its terminal) left it there, and
 * with "Open the last project at startup" on, the next start reopened a project the user had closed.
 */

const { getState } = vi.hoisted(() => ({ getState: vi.fn() }));

vi.mock("electron", () => ({
  app: { getPath: vi.fn(() => os.tmpdir()), isPackaged: false, getVersion: vi.fn(() => "0.0.0-test") },
  BrowserWindow: vi.fn(),
  dialog: {}
}));
vi.mock("@main/main-store", () => ({ mainStore: { getState, dispatch: vi.fn() } }));
vi.mock("@main/projects", () => ({
  getRecentProjects: vi.fn(() => []),
  setRecentProjects: vi.fn(),
  saveKliveProject: vi.fn()
}));

import { markAppStateRestored, saveAppSettings, saveAppSettingsWhenFolderClosed } from "@main/settings-utils";

const PROJECT = "/projects/my-game";

describe("Settings when the open folder closes", () => {
  let dir: string;
  let settingsFile: string;
  const savedFolder = () => JSON.parse(fs.readFileSync(settingsFile, "utf8")).project?.folderPath;
  const withFolder = (folderPath: string | null) => getState.mockReturnValue({ project: { folderPath } });

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "klive-settings-"));
    settingsFile = path.join(dir, "klive.settings");
    vi.stubEnv("KLIVE_SETTINGS_FILE", settingsFile);
    markAppStateRestored();
    withFolder(PROJECT);
    saveAppSettings();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("forgets the closed folder in the settings file at once", () => {
    expect(savedFolder()).toBe(PROJECT);
    withFolder(null);

    expect(saveAppSettingsWhenFolderClosed(PROJECT, null)).toBe(true);

    expect(savedFolder()).toBeNull();
  });

  it("writes nothing when no folder closed", () => {
    const before = fs.statSync(settingsFile).mtimeMs;
    withFolder("/projects/other");

    expect(saveAppSettingsWhenFolderClosed(undefined, "/projects/other")).toBe(false);
    expect(saveAppSettingsWhenFolderClosed(PROJECT, "/projects/other")).toBe(false);
    expect(saveAppSettingsWhenFolderClosed(null, null)).toBe(false);

    expect(fs.statSync(settingsFile).mtimeMs).toBe(before);
    expect(savedFolder()).toBe(PROJECT);
  });
});
