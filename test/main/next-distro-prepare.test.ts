import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/*
 * What the ZX Spectrum Next download dialog starts in the main process: the distribution, where it is
 * remembered, then the model's SD card; and the jobs the dialog polls and cancels.
 */

const home = { dir: "" };
const settings: Record<string, any> = {};
vi.mock("@main/portable", () => ({ getKliveHomeBase: () => home.dir }));
vi.mock("@main/settings-utils", () => ({
  getSettingValue: (id: string) => settings[id],
  setSettingValue: (id: string, value: unknown) => (settings[id] = value)
}));
const obtain = vi.fn();
vi.mock("@main/next-distro/obtainDistribution", async (original) => ({
  ...(await original<object>()),
  obtainDistribution: (...args: any[]) => obtain(...args)
}));

import type { NextDistroProgress } from "@common/zxnext/nextDistribution";
import { NEXT_ROM_SETS } from "@common/zxnext/romSets";
import { DistroJobs, type DistroJob } from "@main/next-distro/distroJobs";
import { NextDistroError } from "@main/next-distro/distroError";
import { distributionImage } from "@main/next-distro/nextDistributions";
import { prepareNextModel } from "@main/next-distro/prepareModel";
import { workingCopyPath } from "@main/next-distro/workingCards";

const MODEL = "ks2-30204";
const SET = "nextzxos-2.10" as const;
const { imageSize } = NEXT_ROM_SETS[SET].distribution;
let folder: string;

beforeEach(() => {
  home.dir = fs.mkdtempSync(path.join(os.tmpdir(), "klive-next-prepare-"));
  folder = path.join(home.dir, "chosen");
  for (const key of Object.keys(settings)) delete settings[key];
  obtain.mockReset().mockImplementation(async (_set: string, options: { folder: string }) => {
    fs.mkdirSync(options.folder, { recursive: true });
    const image = path.join(options.folder, `${SET}.cim`);
    fs.writeFileSync(image, new Uint8Array(3_000_000).fill(9), { mode: 0o444 });
    return image;
  });
});
afterEach(() => fs.rmSync(home.dir, { recursive: true, force: true }));

const prepare = (options: Partial<Parameters<typeof prepareNextModel>[1]> = {}) =>
  prepareNextModel(MODEL, {
    folder,
    userAgent: "test",
    runJob: async () => undefined,
    freeBytes: async () => Number.MAX_SAFE_INTEGER,
    onProgress: () => undefined,
    signal: new AbortController().signal,
    ...options
  });

describe("preparing a Next model", () => {
  it("gets the distribution, remembers its folder and makes a card that can be written to", async () => {
    const steps: NextDistroProgress[] = [];
    await prepare({ onProgress: (progress) => steps.push(progress) });
    expect(distributionImage(SET)).toBe(path.join(folder, `${SET}.cim`));
    const card = workingCopyPath(MODEL);
    expect(fs.readFileSync(card).equals(fs.readFileSync(distributionImage(SET)))).toBe(true);
    expect(fs.statSync(card).mode & 0o200).not.toBe(0);
    expect(steps.at(-1)).toEqual({ step: "card", done: 3_000_000, total: 3_000_000 });
  });

  it("never touches a card that is there", async () => {
    fs.mkdirSync(path.dirname(workingCopyPath(MODEL)), { recursive: true });
    fs.writeFileSync(workingCopyPath(MODEL), "mine");
    await prepare();
    expect(fs.readFileSync(workingCopyPath(MODEL), "utf8")).toBe("mine");
  });

  it("does not start a download the card will have no room after", async () => {
    await expect(prepare({ freeBytes: async () => 2 * imageSize - 1 })).rejects.toMatchObject({
      kind: "noSpace",
      detail: 2 * imageSize
    });
    expect(obtain).not.toHaveBeenCalled();
  });

  it("keeps the distribution when only the card fails", async () => {
    fs.mkdirSync(path.join(workingCopyPath(MODEL), "in-the-way"), { recursive: true });
    await expect(prepare()).rejects.toBeInstanceOf(NextDistroError);
    expect(fs.existsSync(distributionImage(SET))).toBe(true);
    expect(fs.existsSync(`${workingCopyPath(MODEL)}.partial`)).toBe(false);
  });

  it("remembers nothing when the distribution was not had", async () => {
    obtain.mockRejectedValue(new NextDistroError("network", "gone"));
    await expect(prepare()).rejects.toMatchObject({ kind: "network" });
    expect(settings).toEqual({});
  });

  it("leaves no half card when it is cancelled", async () => {
    const abort = new AbortController();
    await expect(prepare({ signal: abort.signal, onProgress: () => abort.abort() })).rejects.toMatchObject({ kind: "cancelled" });
    expect(fs.existsSync(workingCopyPath(MODEL))).toBe(false);
    expect(fs.existsSync(`${workingCopyPath(MODEL)}.partial`)).toBe(false);
  });
});

describe("the jobs the dialog polls", () => {
  function stepped() {
    const calls: Array<Parameters<DistroJob>[0] & { finish: () => void; fail: (err: unknown) => void }> = [];
    const job: DistroJob = (options) =>
      new Promise((resolve, reject) => calls.push({ ...options, finish: () => resolve(undefined), fail: reject }));
    return { job, calls };
  }

  it("is idle, then running with its progress, then done", async () => {
    const { job, calls } = stepped();
    const jobs = new DistroJobs();
    expect(jobs.status(SET)).toEqual({ state: "idle" });
    const finished = jobs.start(SET, job);
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    calls[0].onProgress({ step: "download", done: 1, total: 2 });
    expect(jobs.status(SET)).toEqual({ state: "running", progress: { step: "download", done: 1, total: 2 } });
    void jobs.start(SET, job);
    calls[0].finish();
    await finished;
    expect(calls).toHaveLength(1);
    expect(jobs.status(SET)).toEqual({ state: "done" });
    expect(jobs.status("nextzxos-2.08")).toEqual({ state: "idle" });
  });

  it("says why it failed", async () => {
    const jobs = new DistroJobs();
    await jobs.start(SET, async () => {
      throw new NextDistroError("http", "HTTP 503", 503);
    });
    expect(jobs.status(SET)).toEqual({ state: "failed", error: { kind: "http", message: "HTTP 503", detail: 503 } });
  });

  it("starts again after a cancel only when the cancelled job let go of its files", async () => {
    const { job, calls } = stepped();
    const jobs = new DistroJobs();
    void jobs.start(SET, job);
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    jobs.cancel(SET);
    expect(calls[0].signal.aborted).toBe(true);
    const again = jobs.start(SET, job);
    await Promise.resolve();
    expect(calls).toHaveLength(1);
    calls[0].fail(new Error("aborted"));
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    calls[1].finish();
    await again;
    expect(jobs.status(SET)).toEqual({ state: "done" });
  });
});
