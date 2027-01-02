import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { build } from "esbuild";

/*
 * Getting a ZX Spectrum Next distribution (`dev/plans/NEXT_DISTRIBUTION_PLAN.md`, Phase 1): a small
 * made-up release the manifest is pointed at, served by a local server as GitLab serves the real one
 * (no Content-Length). Nothing here uses the real distribution.
 */

const home = { dir: "" };
const settings: Record<string, unknown> = {};
vi.mock("@main/portable", () => ({ getKliveHomeBase: () => home.dir }));
vi.mock("@main/settings-utils", () => ({
  getSettingValue: (id: string) => settings[id],
  setSettingValue: (id: string, value: unknown) => (settings[id] = value)
}));

import type { NextDistroProgress } from "@common/zxnext/nextDistribution";
import { SETTING_NEXT_DISTRO_LOCATIONS } from "@common/settings/setting-const";
import { NEXT_ROM_SETS } from "@common/zxnext/romSets";
import { withImage } from "@main/next-distro/cimReader";
import { ContentDigest, volumeFiles } from "@main/next-distro/distroContents";
import { NextDistroError } from "@main/next-distro/distroError";
import { runImageJob } from "@main/next-distro/imageJob";
import {
  nextDistroHost,
  nextDistroUrl,
  obtainDistribution,
  type ObtainOptions
} from "@main/next-distro/obtainDistribution";
import {
  defaultDistroFolder,
  distributionImage,
  distributionImages,
  distributionState,
  offeredDistroFolder,
  readDistributionRom,
  recordDistribution
} from "@main/next-distro/nextDistributions";
import { runImageJobInWorker } from "@main/next-distro/runDistroWorker";

const SET = "nextzxos-2.10" as const;
const OTHER = "nextzxos-2.08" as const;
type Files = Record<string, Buffer>;
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const bytes = (size: number, seed: number) => Buffer.from(Uint8Array.from({ length: size }, (_, i) => (i * seed + seed) & 0xff));

const set = NEXT_ROM_SETS[SET];
const LONG = `docs/${"a-long-folder-name/".repeat(8)}a file with a long name.txt`;
const RELEASE: Files = {
  ".gitignore": Buffer.from("*.bak\n"),
  "LICENSE.md": Buffer.from("The Next License (a stand-in)"),
  "docs/BIOS API.txt": Buffer.from("a name with a space that is otherwise 8.3"),
  "docs/readme.txt": Buffer.from("lower case"),
  "docs/README.1ST": Buffer.from("upper case"),
  "docs/empty.txt": Buffer.alloc(0),
  [LONG]: Buffer.from("deep"),
  "src/big.bin": bytes(300_000, 7),
  ...Object.fromEntries(Object.keys(set.files).map((name, i) => [`${set.source.dir}/${name}`, bytes(8192, i + 3)]))
};

/** A tar.gz as `git archive` writes it: a global header, a top folder, PAX headers for long paths */
function tarGz(files: Files, top = "tbblue-abc"): Buffer {
  const blocks: Buffer[] = [];
  const entry = (name: string, type: string, data: Buffer) => {
    const header = Buffer.alloc(512);
    header.write(name.slice(0, 100), 0, "utf8");
    header.write("0000644\0", 100, "latin1");
    header.write(`${data.length.toString(8).padStart(11, "0")}\0`, 124, "latin1");
    header.write(type, 156, "latin1");
    header.write("ustar\u000000", 257, "latin1");
    blocks.push(header, data, Buffer.alloc((512 - (data.length % 512)) % 512));
  };
  const pax = (key: string, value: string) => {
    const body = ` ${key}=${value}\n`;
    let length = body.length + 2;
    while (`${length}${body}`.length !== length) length = `${length}${body}`.length;
    return Buffer.from(`${length}${body}`);
  };
  entry("pax_global_header", "g", pax("comment", "abc"));
  entry(`${top}/`, "5", Buffer.alloc(0));
  for (const [name, data] of Object.entries(files)) {
    const full = `${top}/${name}`;
    if (full.length > 100) entry("long", "x", pax("path", full));
    entry(full, "0", data);
  }
  blocks.push(Buffer.alloc(1024));
  return zlib.gzipSync(Buffer.concat(blocks));
}

function zip(files: Files, top = "tbblue-abc"): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [file, data] of Object.entries(files)) {
    const name = Buffer.from(`${top}/${file}`);
    const packed = zlib.deflateRawSync(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, packed);
    centrals.push(central, name);
    offset += 30 + name.length + packed.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}

function factsOf(files: Files) {
  const digest = new ContentDigest();
  for (const [name, data] of Object.entries(files)) digest.add(name, data);
  return digest.facts();
}

type Route = { status?: number; headers?: Record<string, string>; body?: Buffer; cutAt?: number; hold?: boolean };
let server: http.Server;
let host: string;
let route: Route;
let requests: http.IncomingMessage[];
let folder: string;
const saved = structuredClone({ [SET]: set, [OTHER]: NEXT_ROM_SETS[OTHER] });
const archive = tarGz(RELEASE);

beforeAll(async () => {
  server = http.createServer((req, res) => {
    requests.push(req);
    res.writeHead(route.status ?? 200, route.headers);
    if (route.hold) return void res.write(route.body!.subarray(0, 1000));
    if (route.cutAt !== undefined) {
      res.write(route.body!.subarray(0, route.cutAt));
      return void setTimeout(() => res.socket?.destroy(), 20);
    }
    // --- In two writes: chunked, without a Content-Length, as GitLab answers
    if (route.body) res.write(route.body.subarray(0, 100));
    res.end(route.body?.subarray(100));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  host = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
});
afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => {
  home.dir = fs.mkdtempSync(path.join(os.tmpdir(), "klive-next-distro-"));
  folder = path.join(home.dir, "chosen", "folder");
  for (const key of Object.keys(settings)) delete settings[key];
  requests = [];
  route = { body: archive };
  Object.assign(set.distribution, factsOf(RELEASE), { approxDownloadSize: archive.length, imageSize: 1_000_000 });
  for (const [name, info] of Object.entries(set.files)) info.sha256 = sha(RELEASE[`${set.source.dir}/${name}`]);
});
afterEach(() => {
  server.closeAllConnections();
  for (const id of [SET, OTHER] as const) {
    Object.assign(NEXT_ROM_SETS[id].distribution, saved[id].distribution);
    for (const [name, info] of Object.entries(saved[id].files)) Object.assign(NEXT_ROM_SETS[id].files[name], info);
  }
  fs.chmodSync(home.dir, 0o755);
  fs.rmSync(home.dir, { recursive: true, force: true });
});

const obtain = (options: Partial<ObtainOptions> = {}) =>
  obtainDistribution(SET, { folder, host, userAgent: "klive-test", runJob: runImageJob, ...options });
const failure = async (promise: Promise<unknown>): Promise<NextDistroError> => {
  const err = await promise.then(
    () => new Error("it succeeded"),
    (reason) => reason
  );
  expect(err).toBeInstanceOf(NextDistroError);
  return err;
};
const left = () => (fs.existsSync(folder) ? fs.readdirSync(folder) : []);
const userFile = (name: string, data: Buffer) => {
  const file = path.join(home.dir, name);
  fs.writeFileSync(file, data);
  return file;
};

describe("downloading a distribution", () => {
  it("puts every file of the release on a read-only image, with its name and bytes unchanged", async () => {
    const image = await obtain();
    expect(image).toBe(path.join(folder, `${SET}.cim`));
    expect(left()).toEqual([`${SET}.cim`]);
    expect(fs.statSync(image).mode & 0o222).toBe(0);
    const onImage = withImage(image, (volume) => [...volumeFiles(volume)]);
    expect(Object.fromEntries(onImage.map((f) => [f.path, sha(f.data)]))).toEqual(
      Object.fromEntries(Object.entries(RELEASE).map(([name, data]) => [name, sha(data)]))
    );
  });

  it("asks GitLab for the pinned commit, and not as a web page", async () => {
    await obtain();
    const { commit } = set.source;
    expect(requests.map((r) => r.url)).toEqual([`/thesmog358/tbblue/-/archive/${commit}/tbblue-${commit}.tar.gz`]);
    expect(requests[0].headers["user-agent"]).toBe("klive-test");
    // --- GitLab answers 406 to an archive request that carries it
    expect(requests[0].headers).not.toHaveProperty("sec-fetch-mode");
    expect(nextDistroUrl(SET)).toMatch(/^https:\/\/gitlab\.com\/thesmog358\/tbblue\//);
  });

  it("takes another host only when Klive is not packaged", () => {
    const env = { KLIVE_NEXT_DISTRO_BASE_URL: "http://localhost:1" };
    expect(nextDistroHost(false, env)).toBe("http://localhost:1/");
    expect(nextDistroHost(true, env)).toBe("https://gitlab.com/");
  });

  it("reports the three steps in order, up to their totals", async () => {
    const seen: NextDistroProgress[] = [];
    await obtain({ onProgress: (p) => seen.push(p) });
    expect([...new Set(seen.map((p) => p.step))]).toEqual(["download", "image", "check"]);
    const last = (step: string) => seen.filter((p) => p.step === step).pop()!;
    expect(last("download")).toMatchObject({ done: archive.length, total: archive.length });
    for (const step of ["image", "check"]) {
      const count = Object.keys(RELEASE).length;
      expect(last(step)).toMatchObject({ done: count, total: count });
    }
  });

  it("makes the same image from the same release every time", async () => {
    const first = sha(fs.readFileSync(await obtain()));
    fs.rmSync(path.join(folder, `${SET}.cim`), { force: true });
    expect(sha(fs.readFileSync(await obtain()))).toBe(first);
  });

  it("uses a good image that is already there, and downloads nothing", async () => {
    await obtain();
    requests = [];
    await obtain();
    expect(requests).toEqual([]);
  });

  it("clears what a crash left", async () => {
    fs.mkdirSync(folder, { recursive: true });
    for (const name of [`${SET}.download.partial`, `${SET}.cim.partial`]) fs.writeFileSync(path.join(folder, name), "old");
    await obtain();
    expect(left()).toEqual([`${SET}.cim`]);
  });
});

describe("a distribution that cannot be had", () => {
  const without = (name: string) => Object.fromEntries(Object.entries(RELEASE).filter(([key]) => key !== name));
  it.each<[string, Files]>([
    ["a changed file", { ...RELEASE, "LICENSE.md": Buffer.from("The Next License (a stand-IN)") }],
    ["a missing file", without("LICENSE.md")],
    ["an extra file", { ...RELEASE, "extra.txt": Buffer.from("x") }],
    ["a renamed file", { ...without("LICENSE.md"), "LICENCE.md": RELEASE["LICENSE.md"] }],
    ["a path that escapes", { ...without("LICENSE.md"), "../LICENSE.md": RELEASE["LICENSE.md"] }]
  ])("is refused for %s", async (_what, files) => {
    route = { body: tarGz(files) };
    expect((await failure(obtain())).kind).toBe("wrongContents");
    expect(left()).toEqual([]);
  });

  it("is refused for an archive cut short that looks complete", async () => {
    route = { body: archive.subarray(0, archive.length - 500) };
    expect((await failure(obtain())).kind).toBe("wrongContents");
    expect(left()).toEqual([]);
  });

  it("names the release when it is another one", async () => {
    Object.assign(NEXT_ROM_SETS[OTHER].distribution, factsOf(RELEASE));
    set.distribution.contentSha256 = "0".repeat(64);
    expect(await failure(obtain())).toMatchObject({ kind: "wrongRelease", detail: OTHER });
  });

  it.each([404, 406, 429, 503, 302])("says the server answered %i", async (status) => {
    route = { status, headers: status === 302 ? { location: `${host}elsewhere` } : {} };
    expect(await failure(obtain())).toMatchObject({ kind: "http", detail: status });
    expect(requests).toHaveLength(1);
    expect(left()).toEqual([]);
  });

  it("says the connection broke", async () => {
    route = { body: archive, cutAt: 1000 };
    expect((await failure(obtain())).kind).toBe("network");
    expect(left()).toEqual([]);
    expect((await failure(obtain({ host: "http://127.0.0.1:1/" }))).kind).toBe("network");
  });

  it("stops a download that is far too big", async () => {
    set.distribution.approxDownloadSize = 100;
    expect((await failure(obtain())).kind).toBe("wrongContents");
    expect(left()).toEqual([]);
  });

  it("does not start without room for the archive and the image", async () => {
    const needed = 1_000_000 + Math.ceil(archive.length * 1.1);
    expect(await failure(obtain({ freeBytes: async () => needed - 1 }))).toMatchObject({ kind: "noSpace", detail: needed });
    expect(requests).toEqual([]);
    await obtain({ freeBytes: async () => needed });
  });

  it("says the disk filled up while it was working", async () => {
    const runJob = () => Promise.reject(Object.assign(new Error("ENOSPC: no space left"), { code: "ENOSPC" }));
    expect((await failure(obtain({ runJob }))).kind).toBe("noSpace");
    expect(left()).toEqual([]);
  });

  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)("refuses a folder it cannot write to", async () => {
    fs.chmodSync(home.dir, 0o555);
    expect((await failure(obtain())).kind).toBe("noPermission");
    expect(requests).toEqual([]);
  });

  it("refuses a folder inside the app, through a link too", async () => {
    const appFolder = path.join(home.dir, "app");
    fs.mkdirSync(appFolder);
    expect((await failure(obtain({ folder: path.join(appFolder, "a/b"), appFolder }))).kind).toBe("insideApp");
    if (process.platform !== "win32") {
      fs.symlinkSync(appFolder, path.join(home.dir, "link"));
      expect((await failure(obtain({ folder: path.join(home.dir, "link/a"), appFolder }))).kind).toBe("insideApp");
    }
    expect(fs.readdirSync(appFolder)).toEqual([]);
    await obtain({ folder: path.join(home.dir, "app-data"), appFolder });
  });

  it("never touches a file of that name it did not make", async () => {
    fs.mkdirSync(folder, { recursive: true });
    const image = path.join(folder, `${SET}.cim`);
    fs.writeFileSync(image, "mine");
    expect(await failure(obtain())).toMatchObject({ kind: "foreignFile", detail: image });
    expect(fs.readFileSync(image, "utf8")).toBe("mine");
    expect(requests).toEqual([]);
  });
});

describe("cancelling", () => {
  it("stops a stalled download and leaves nothing", async () => {
    route = { body: archive, hold: true };
    const abort = new AbortController();
    const running = failure(obtain({ signal: abort.signal, onProgress: () => abort.abort() }));
    expect((await running).kind).toBe("cancelled");
    expect(left()).toEqual([]);
  });

  it.each(["image", "check"])("stops in the %s step and leaves nothing", async (step) => {
    const abort = new AbortController();
    const onProgress = (p: NextDistroProgress) => p.step === step && p.done === 3 && abort.abort();
    expect((await failure(obtain({ signal: abort.signal, onProgress }))).kind).toBe("cancelled");
    expect(left()).toEqual([]);
  });
});

describe("a copy the user downloaded", () => {
  it("may be GitLab's .tar.gz or .zip, or an image Klive made; the file stays", async () => {
    const images: string[] = [];
    for (const data of [archive, zip(RELEASE)]) {
      const file = userFile("download", data);
      const image = await obtain({ file });
      images.push(sha(fs.readFileSync(image)));
      expect(fs.existsSync(file)).toBe(true);
      fs.rmSync(path.join(home.dir, "other.cim"), { force: true });
      fs.renameSync(image, path.join(home.dir, "other.cim"));
    }
    expect(images[1]).toBe(images[0]);
    const image = await obtain({ file: path.join(home.dir, "other.cim") });
    expect(sha(fs.readFileSync(image))).toBe(images[0]);
    expect(requests).toEqual([]);
  });

  it("is refused when it is something else", async () => {
    expect((await failure(obtain({ file: userFile("a.txt", Buffer.from("hello")) }))).kind).toBe("unreadable");
    expect((await failure(obtain({ file: path.join(home.dir, "none") }))).kind).toBe("unreadable");
    expect((await failure(obtain({ file: userFile("b.zip", zip({ "a.txt": Buffer.from("a") })) }))).kind).toBe("wrongContents");
    expect(left()).toEqual([]);
  });

  it("is refused when an image's files were changed", async () => {
    const image = await obtain();
    const data = fs.readFileSync(image);
    fs.rmSync(image, { force: true });
    data[data.indexOf("The Next License")] ^= 1;
    expect((await failure(obtain({ file: userFile("worked-on.cim", data) }))).kind).toBe("wrongContents");
    expect(left()).toEqual([]);
  });
});

describe("where the distributions are", () => {
  it("is the default folder until another one is chosen, for each set by itself", () => {
    expect(defaultDistroFolder()).toBe(path.join(home.dir, "Klive", "next-distro"));
    expect(offeredDistroFolder()).toBe(defaultDistroFolder());
    recordDistribution(OTHER, defaultDistroFolder());
    // --- Not as a path, so a portable Klive can move
    expect(JSON.stringify(settings[SETTING_NEXT_DISTRO_LOCATIONS])).not.toContain(home.dir);
    recordDistribution(SET, folder);
    expect(offeredDistroFolder()).toBe(folder);
    expect(distributionImage(SET)).toBe(path.join(folder, `${SET}.cim`));
    expect(distributionImage(OTHER)).toBe(path.join(defaultDistroFolder(), `${OTHER}.cim`));
  });

  it("gives the ROMs of a ready set, as copies", async () => {
    const error = (run: () => unknown) => {
      try {
        run();
      } catch (err) {
        return (err as NextDistroError).kind;
      }
      return undefined;
    };
    recordDistribution(SET, folder);
    expect(distributionState(SET)).toBe("missing");
    expect(error(() => readDistributionRom(SET, "enNextZX.rom"))).toBe("missing");

    const image = await obtain();
    expect(distributionState(SET)).toBe("ready");
    const expected = RELEASE[`${set.source.dir}/enNextZX.rom`];
    readDistributionRom(SET, "enNextZX.rom").fill(0);
    expect(sha(readDistributionRom(SET, "enNextZX.rom"))).toBe(sha(expected));

    // --- Cut short, then gone: both noticed without a restart
    fs.chmodSync(image, 0o644);
    fs.truncateSync(image, fs.statSync(image).size - 1);
    expect(distributionState(SET)).toBe("damaged");
    expect(error(() => readDistributionRom(SET, "enNextZX.rom"))).toBe("damaged");
    fs.rmSync(image);
    expect(distributionState(SET)).toBe("missing");
  });

  it("in a development run, takes the developer's image while the user has none", async () => {
    const own = distributionImage(SET);
    vi.stubEnv("KLIVE_NEXT_DISTRO_DEV", folder);
    try {
      expect(distributionImages()[SET]).toBe(own);
      const fetched = await obtain();
      expect(distributionImage(SET)).toBe(fetched);
      expect(distributionState(SET)).toBe("ready");
      fs.mkdirSync(path.dirname(own), { recursive: true });
      fs.writeFileSync(own, "the user's");
      expect(distributionImage(SET)).toBe(own);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("does not take an image whose ROM was changed", async () => {
    recordDistribution(SET, folder);
    const image = await obtain();
    const data = fs.readFileSync(image);
    const rom = RELEASE[`${set.source.dir}/enNextZX.rom`];
    data[data.indexOf(rom.subarray(0, 512))] ^= 1;
    fs.chmodSync(image, 0o644);
    fs.writeFileSync(image, data);
    expect(distributionState(SET)).toBe("damaged");
  });
});

describe("the worker", () => {
  let workerFile: string;
  beforeEach(async () => {
    workerFile = path.join(home.dir, "distroWorker.js");
    await build({
      entryPoints: ["src/main/next-distro/distroWorker.ts"],
      outfile: workerFile,
      bundle: true,
      platform: "node",
      format: "cjs",
      logLevel: "silent",
      tsconfig: "build/tsconfig.node.json"
    });
  });

  it("knows the real manifest: it refuses the made-up release with the reason", async () => {
    const file = userFile("a.tar.gz", archive);
    const image = path.join(home.dir, "a.cim");
    const error = await failure(runImageJobInWorker({ kind: "build", setId: SET, archive: file, image }, {}, workerFile));
    expect(error.kind).toBe("wrongContents");
    expect(error.message).toContain(saved[SET].distribution.contentSha256);
  });

  it("bundles without Electron", () => {
    expect(fs.readFileSync(workerFile, "utf8")).not.toMatch(/require\("electron"\)/);
  });

  it("is stopped by a cancel, and says so when it is missing", async () => {
    const job = { kind: "build", setId: SET, archive: userFile("a.tar.gz", archive), image: path.join(home.dir, "a.cim") } as const;
    const abort = new AbortController();
    const running = failure(runImageJobInWorker(job, { signal: abort.signal }, workerFile));
    abort.abort();
    expect((await running).kind).toBe("cancelled");
    expect((await failure(runImageJobInWorker(job, {}, path.join(home.dir, "none.js")))).kind).toBe("failed");
  });
});

describe("the manifest's records", () => {
  it.each(Object.values(saved))("$id has a complete one", ({ distribution: d }) => {
    expect(d.fileCount).toBeGreaterThan(1000);
    expect(d.contentSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(Date.parse(d.date)).toBeGreaterThan(0);
    expect(d.imageSize).toBeGreaterThan(d.unpackedSize);
    expect(d.approxDownloadSize).toBeLessThan(d.unpackedSize);
  });
});
