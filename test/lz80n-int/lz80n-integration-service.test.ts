import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";

import { LZ80N_TOOL } from "@main/lz80n-integration/lz80n-integration-service";
import {
  defaultDownloadFolder,
  downloadToolRelease,
  listToolReleases,
  validateToolExecutable
} from "@main/tool-install/external-tool-service";

const BASE = "https://github.com/zstarczali/LZ80N/releases/download/v2.1.0/";
const folders: string[] = [];
const tempFolder = () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "klive-lz80n-test-"));
  folders.push(folder);
  return folder.replaceAll("\\", "/");
};

afterEach(() => {
  for (const folder of folders.splice(0)) fs.rmSync(folder, { recursive: true, force: true });
});

describe("LZ80N releases", () => {
  const files = [
    "lz80n-2.1.0-linux-x64.tar.gz",
    "lz80n-2.1.0-macos-arm64.tar.gz",
    "lz80n-2.1.0-macos-x64.tar.gz",
    "lz80n-2.1.0-windows-x64.zip",
    "lz80n-2.1.0-zxnext-sdcard.zip",
    "manual-en.pdf",
    "README.txt",
    "SHA256SUMS.txt"
  ];
  const fetch = async () => ({
    ok: true,
    status: 200,
    statusText: "OK",
    json: async () => [
      {
        tag_name: "v2.1.0",
        name: "2.1.0",
        assets: files.map((name) => ({ name, browser_download_url: BASE + name, size: 10 }))
      }
    ]
  });

  it.each([
    ["macos", "arm64", "lz80n-2.1.0-macos-arm64.tar.gz"],
    ["macos", "x64", "lz80n-2.1.0-macos-x64.tar.gz"],
    ["linux", "x64", "lz80n-2.1.0-linux-x64.tar.gz"],
    ["windows", "x64", "lz80n-2.1.0-windows-x64.zip"]
  ] as const)("suggests the compiler for %s %s, never the manual or the SD card", async (platform, arch, name) => {
    const result = await listToolReleases(LZ80N_TOOL, {}, { fetch, platform, arch });
    expect(result.suggestedAsset?.name).toBe(name);
    expect(result.releases[0].assets.map((a) => a.name)).toEqual(files.slice(0, 4));
  });
});

describe("LZ80N download", () => {
  // --- A plain executable keeps the archive code out of it: that has its own tests
  const data = Buffer.from("compiler");
  const sha256 = crypto.createHash("sha256").update(data).digest("hex");
  const download = async (sums: string, destinationFolder = tempFolder()) => {
    const urls: string[] = [];
    const result = await downloadToolRelease(
      LZ80N_TOOL,
      {
        releaseTag: "v2.1.0",
        asset: {
          name: "lz80nc",
          downloadUrl: `${BASE}lz80nc`,
          size: data.length,
          kind: "binary",
          platform: "macos",
          arch: "arm64",
          compatible: true
        },
        destinationFolder
      },
      {
        isWindows: false,
        fetch: async (url: string) => {
          urls.push(url);
          const body = url.endsWith("SHA256SUMS.txt") ? Buffer.from(sums) : data;
          return {
            ok: true,
            status: 200,
            statusText: "OK",
            arrayBuffer: async () => new Uint8Array(body).buffer,
            json: async () => undefined
          };
        }
      }
    );
    return { result, urls, destinationFolder };
  };

  it("installs a file that matches the release's checksum", async () => {
    const { result, urls, destinationFolder } = await download(`${"0".repeat(64)}  other.zip\n${sha256}  lz80nc\n`);
    expect(result).toMatchObject({ ok: true, executablePath: `${destinationFolder}/lz80n/v2.1.0/lz80nc` });
    expect(urls).toEqual([`${BASE}lz80nc`, `${BASE}SHA256SUMS.txt`]);
  });

  it("creates the default folder, without a second lz80n in the path", async () => {
    const folder = defaultDownloadFolder(LZ80N_TOOL, tempFolder());
    const { result } = await download(`${sha256}  lz80nc\n`, folder);
    expect(result.executablePath).toBe(`${folder}/v2.1.0/lz80nc`);
  });

  it("offers a release that is already in the folder instead of downloading it again", async () => {
    const sums = `${sha256}  lz80nc\n`;
    const first = await download(sums);
    const second = await download(sums, first.destinationFolder);
    expect(second.result).toMatchObject({
      ok: true,
      alreadyDownloaded: true,
      executablePath: first.result.executablePath
    });
    expect(second.urls).toEqual([]);
  });

  it("removes the default folder it created when the download fails", async () => {
    const folder = defaultDownloadFolder(LZ80N_TOOL, tempFolder());
    expect((await download("", folder)).result.ok).toBe(false);
    expect(fs.existsSync(folder)).toBe(false);
  });

  it.each([
    ["a different checksum", `${"0".repeat(64)}  lz80nc\n`],
    ["no checksum", `${sha256}  other.zip\n`]
  ])("refuses a file with %s and leaves nothing behind", async (_, sums) => {
    const { result, destinationFolder } = await download(sums);
    expect(result.ok).toBe(false);
    expect(result.error).toContain("does not match its checksum");
    expect(fs.readdirSync(destinationFolder)).toEqual([]);
  });
});

describe.skipIf(process.platform === "win32")("LZ80N executable test", () => {
  /** A stand-in for `lz80nc`: a Node script that answers `--version` and writes the output file. */
  const fakeCompiler = (version: string, output = "NextV1.2", exitCode = 0) => {
    const file = path.join(tempFolder(), "lz80nc");
    fs.writeFileSync(
      file,
      `#!${process.execPath}
const args = process.argv.slice(2);
if (args.includes("--version")) { console.log("lz80nc ${version}"); process.exit(0); }
if (${exitCode}) { console.error("error: broken"); process.exit(${exitCode}); }
require("fs").writeFileSync(args[args.indexOf("-o") + 1], ${JSON.stringify(output)});
`,
      { mode: 0o755 }
    );
    return file;
  };

  it("accepts a compiler that writes a .nex file", async () => {
    const result = await validateToolExecutable(LZ80N_TOOL, fakeCompiler("2.1.0"));
    expect(result).toMatchObject({ ok: true });
    expect(result.version).toContain("2.1.0");
  });

  it.each([
    ["2.0.9", false],
    ["1.10.0", false],
    ["2.10.0", true],
    ["3.0.0", true]
  ])("version %s: accepted %s", async (version, ok) => {
    const result = await validateToolExecutable(LZ80N_TOOL, fakeCompiler(version));
    expect(result.ok).toBe(ok);
    if (!ok) expect(result.error).toContain("2.1.0 or later");
  });

  it("refuses one that fails or writes something else", async () => {
    expect((await validateToolExecutable(LZ80N_TOOL, fakeCompiler("2.1.0", "", 1))).error).toContain("error: broken");
    expect((await validateToolExecutable(LZ80N_TOOL, fakeCompiler("2.1.0", "junk"))).error).toContain("not a .nex file");
  });
});
