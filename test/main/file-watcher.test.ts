import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@main/main-store", () => ({ mainStore: {} }));
vi.mock("@main/floating-windows-host", () => ({ broadcastToIdeRenderers: vi.fn() }));

import { FILE_CHANGE_MAX_WAIT_MS, FILE_CHANGE_SETTLE_MS, FileChangeWatcher } from "@main/file-watcher";

let folder: string;
let reports: (string[] | undefined)[];
let watcher: FileChangeWatcher;
const dispatch = vi.fn();

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), "klive-watch-"));
  reports = [];
  dispatch.mockClear();
  watcher = new FileChangeWatcher({ dispatch } as any, (files) => reports.push(files));
});

afterEach(() => {
  watcher.stopWatching();
  vi.restoreAllMocks();
  vi.useRealTimers();
  fs.rmSync(folder, { recursive: true, force: true });
});

const slashed = (...parts: string[]) => path.join(folder, ...parts).replace(/\\/g, "/");

describe("FileChangeWatcher on a real folder", () => {
  it("reports a file changed in a subfolder, however the other program saves it", async () => {
    fs.mkdirSync(path.join(folder, "code"));
    const file = path.join(folder, "code", "a.asm");
    fs.writeFileSync(file, "nop");
    watcher.startWatching(folder);
    // --- macOS starts the watch asynchronously: rewrite the file until a change arrives
    await vi.waitFor(
      () => {
        if (!reports.length) fs.writeFileSync(file, "nop");
        expect(reports.flat()).toContain(slashed("code", "a.asm"));
      },
      { timeout: 10_000, interval: FILE_CHANGE_SETTLE_MS * 3 }
    );
    await new Promise((resolve) => setTimeout(resolve, FILE_CHANGE_SETTLE_MS * 3));

    reports.length = 0;
    fs.writeFileSync(path.join(folder, "code", "a.tmp"), "ret");
    fs.renameSync(path.join(folder, "code", "a.tmp"), file);
    await vi.waitFor(() => expect(reports.flat()).toContain(slashed("code", "a.asm")), { timeout: 5000 });
  });

  it("does not throw for a folder that cannot be watched", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => watcher.startWatching(path.join(folder, "missing"))).not.toThrow();
  });
});

describe("FileChangeWatcher batches", () => {
  let emit: (event: string, name: string | null) => void;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(fs, "watch").mockImplementation(((_f: string, _o: unknown, listener: typeof emit) => {
      emit = listener;
      return { on: vi.fn(), close: vi.fn() };
    }) as any);
    watcher.startWatching(folder);
  });

  it("gathers a burst into one report, and refreshes the explorer only for a rename", () => {
    emit("change", "a.asm");
    emit("change", "a.asm");
    emit("change", "b.asm");
    vi.advanceTimersByTime(FILE_CHANGE_SETTLE_MS);
    expect(reports).toEqual([[slashed("a.asm"), slashed("b.asm")]]);
    expect(dispatch).not.toHaveBeenCalled();
    emit("rename", "c.asm");
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it("reports during changes that never pause", () => {
    for (let t = 0; t <= FILE_CHANGE_MAX_WAIT_MS; t += 50) {
      emit("change", "build.log");
      vi.advanceTimersByTime(50);
    }
    expect(reports.length).toBeGreaterThan(0);
  });

  it("reports that anything may have changed when the system gives no name", () => {
    emit("change", "a.asm");
    emit("change", null);
    vi.advanceTimersByTime(FILE_CHANGE_SETTLE_MS);
    expect(reports).toEqual([undefined]);
  });

  it("reports nothing after it stopped", () => {
    emit("change", "a.asm");
    watcher.stopWatching();
    vi.advanceTimersByTime(FILE_CHANGE_MAX_WAIT_MS);
    expect(reports).toEqual([]);
  });
});
