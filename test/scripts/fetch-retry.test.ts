import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";

const { fetchWithRetry } = createRequire(import.meta.url)("../../dev/scripts/fetch-retry.cjs") as {
  fetchWithRetry: (url: string, options?: { attempts?: number; delayMs?: number; timeoutMs?: number }) => Promise<Buffer>;
};

const URL = "https://example.test/rom.bin";
const status = (code: number) => new Response("no", { status: code });

describe("fetchWithRetry", () => {
  const fetchMock = vi.fn<() => Promise<Response>>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("tries again after a 503 and a network error", async () => {
    fetchMock
      .mockResolvedValueOnce(status(503))
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(new Response("rom"));
    expect((await fetchWithRetry(URL, { delayMs: 0 })).toString()).toBe("rom");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("gives up after the last attempt with the last problem", async () => {
    fetchMock.mockImplementation(async () => status(503));
    await expect(fetchWithRetry(URL, { attempts: 3, delayMs: 0 })).rejects.toThrow(`${URL}: HTTP 503`);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("does not repeat a request that cannot succeed", async () => {
    fetchMock.mockImplementation(async () => status(404));
    await expect(fetchWithRetry(URL, { delayMs: 0 })).rejects.toThrow("HTTP 404");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
