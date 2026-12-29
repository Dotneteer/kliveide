import fs from "fs";
import os from "os";
import path from "path";
import { execa } from "execa";

import type {
  ToolProbeResult,
  ToolRelease,
  ToolReleaseArch,
  ToolReleaseAssetKind,
  ToolReleaseAsset,
  ToolReleaseDownloadRequest,
  ToolReleaseDownloadResult,
  ToolReleaseListRequest,
  ToolReleaseListResult,
  ToolReleasePlatform
} from "@common/messaging/ToolIntegration";
import { extractArchive, safeJoin } from "./archive";
import { downloadToFile, type FetchLike } from "./download";

/*
 * Setting up an external command-line tool that is one executable (sjasmplus, LZ80N): looking at a path, finding it
 * on the PATH, listing and downloading its GitHub releases, and testing it by a small compile. The tool's own part
 * is its `ExternalToolSpec`.
 */

export type ExternalToolSpec = {
  /** The name in messages. */
  name: string;
  /** The executable's file name, without Windows' `.exe`. */
  executable: string;
  releasesUrl: string;
  /** The download folder, under the one the user picks or the home folder; also in the temporary folders' names. */
  folder: string;
  /** Release files that are not the tool (its manual, its examples): never offered. */
  isToolAsset?: (assetName: string) => boolean;
  /** The release's file of SHA-256 sums (`<hash>  <file>` lines); a download is checked against it. */
  checksumsFile?: string;
  /** Compiles a small program in `folder`; `error` says why it did not work. */
  smokeTest: (executablePath: string, folder: string) => Promise<{ stdout: string; stderr: string; error?: string }>;
  /** Why this version cannot be used, if it cannot. */
  versionProblem?: (version: string | undefined) => string | undefined;
};

const normalizeExecutablePath = (executablePath: string) => executablePath.replaceAll("\\", "/");
const executableName = (spec: ExternalToolSpec, isWindows: boolean) => (isWindows ? `${spec.executable}.exe` : spec.executable);
const userAgent = (spec: ExternalToolSpec) => `klive-ide-${spec.folder}-integration`;

type GithubReleaseAsset = {
  name?: unknown;
  browser_download_url?: unknown;
  size?: unknown;
};

type GithubRelease = {
  tag_name?: unknown;
  name?: unknown;
  prerelease?: unknown;
  published_at?: unknown;
  html_url?: unknown;
  assets?: unknown;
};

export function probeToolPath(
  spec: ExternalToolSpec,
  itemPath: string,
  isWindows = process.platform === "win32"
): ToolProbeResult {
  if (typeof itemPath !== "string" || !itemPath.trim()) {
    return { ok: false, error: "Path is empty." };
  }

  const normalizedInput = itemPath.trim();
  if (!fs.existsSync(normalizedInput)) {
    return { ok: false, error: `Path does not exist: ${normalizedInput}` };
  }

  const stat = fs.statSync(normalizedInput);
  if (stat.isDirectory()) {
    const executablePath = path.join(normalizedInput, executableName(spec, isWindows));
    if (!fs.existsSync(executablePath)) {
      return {
        ok: false,
        installFolder: normalizeExecutablePath(normalizedInput),
        executablePath: normalizeExecutablePath(executablePath),
        error: `The selected folder does not contain ${executableName(spec, isWindows)}.`
      };
    }
    return {
      ok: true,
      installFolder: normalizeExecutablePath(normalizedInput),
      executablePath: normalizeExecutablePath(executablePath)
    };
  }

  if (!stat.isFile()) {
    return { ok: false, error: `Path is not a file or folder: ${normalizedInput}` };
  }

  return {
    ok: true,
    installFolder: normalizeExecutablePath(path.dirname(normalizedInput)),
    executablePath: normalizeExecutablePath(normalizedInput)
  };
}

export function getToolPathSuggestions(
  spec: ExternalToolSpec,
  envPath = process.env.PATH ?? "",
  isWindows = process.platform === "win32",
  pathExt = process.env.PATHEXT ?? ""
): ToolProbeResult[] {
  const executableNames = getPathExecutableNames(spec.executable, isWindows, pathExt);
  const seenPaths = new Set<string>();
  const suggestions: ToolProbeResult[] = [];

  for (const pathEntry of envPath.split(path.delimiter)) {
    const folder = stripPathEntryQuotes(pathEntry);
    if (!folder) continue;

    for (const executableName of executableNames) {
      const executablePath = path.join(folder, executableName);
      const normalizedPath = normalizeExecutablePath(executablePath);
      const lookupKey = isWindows ? normalizedPath.toLowerCase() : normalizedPath;
      if (seenPaths.has(lookupKey)) continue;
      seenPaths.add(lookupKey);

      if (!isUsablePathExecutable(executablePath, isWindows)) continue;

      const probe = probeToolPath(spec, executablePath, isWindows);
      if (probe.ok) {
        suggestions.push(probe);
      }
    }
  }

  return suggestions;
}

export async function listToolReleases(
  spec: ExternalToolSpec,
  request: ToolReleaseListRequest = {},
  options: {
    fetch?: FetchLike;
    platform?: ToolReleasePlatform;
    arch?: ToolReleaseArch;
  } = {}
): Promise<ToolReleaseListResult> {
  const fetcher = options.fetch ?? (globalThis.fetch as FetchLike | undefined);
  if (!fetcher) {
    throw new Error("Network fetch is not available in this runtime.");
  }

  const response = await fetcher(spec.releasesUrl, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": userAgent(spec)
    }
  });

  if (!response.ok) {
    throw new Error(
      `Cannot list ${spec.name} releases. GitHub returned ${response.status} ${response.statusText}.`
    );
  }

  const body = await response.json();
  if (!Array.isArray(body)) {
    throw new Error(`Cannot list ${spec.name} releases. GitHub returned an unexpected response.`);
  }

  const targetPlatform = options.platform ?? getCurrentReleasePlatform();
  const targetArch = options.arch ?? getCurrentReleaseArch();
  const releases = body
    .map((release) => mapGithubRelease(spec, release as GithubRelease, targetPlatform, targetArch))
    .filter((release): release is ToolRelease => !!release)
    .filter((release) => request.includePrereleases || !release.prerelease)
    .sort(compareReleasesByPublishedAtDesc);

  const suggestedRelease = releases.find((release) => release.compatibleAssets.length > 0);
  return {
    releases,
    suggestedRelease,
    suggestedAsset: suggestedRelease?.compatibleAssets[0],
    targetPlatform
  };
}

/** Where releases go unless the user picks another folder: `~/<tool>`. */
export function defaultDownloadFolder(spec: ExternalToolSpec, home = os.homedir()): string {
  return normalizeExecutablePath(path.join(home, spec.folder));
}

export async function downloadToolRelease(
  spec: ExternalToolSpec,
  request: ToolReleaseDownloadRequest,
  options: {
    fetch?: FetchLike;
    isWindows?: boolean;
  } = {}
): Promise<ToolReleaseDownloadResult> {
  const error = validateDownloadRequest(spec, request);
  if (error) {
    return { ok: false, error };
  }

  const fetcher = options.fetch ?? (globalThis.fetch as FetchLike | undefined);
  if (!fetcher) {
    return { ok: false, error: "Network fetch is not available in this runtime." };
  }

  const isWindows = options.isWindows ?? (process.platform === "win32");
  const destinationFolder = request.destinationFolder.trim();
  const releaseTag = request.releaseTag.trim();
  const assetName = request.asset.name.trim();
  // --- A folder that is already the tool's own (the default one is) gets no second level of the same name
  const toolFolder =
    path.basename(destinationFolder).toLowerCase() === spec.folder
      ? destinationFolder
      : path.join(destinationFolder, spec.folder);
  const installFolder = path.join(toolFolder, sanitizePathSegment(releaseTag));
  const normalizedInstallFolder = normalizeExecutablePath(installFolder);

  // --- The default folder does not exist before the first download
  const createsFolder = toolFolder === destinationFolder && !fs.existsSync(destinationFolder);
  if (createsFolder) {
    try {
      fs.mkdirSync(destinationFolder);
    } catch {
      // --- Its parent is missing or read-only: reported below
    }
  }

  if (!fs.existsSync(destinationFolder) || !fs.statSync(destinationFolder).isDirectory()) {
    return { ok: false, installFolder: normalizedInstallFolder, error: "Destination folder does not exist." };
  }

  if (fs.existsSync(installFolder)) {
    // --- Downloaded before: offer that one; the dialog tests it like a fresh download
    const existing = fs.statSync(installFolder).isDirectory() && findExecutable(spec, installFolder, isWindows);
    if (existing) {
      return { ...probeToolPath(spec, existing, isWindows), releaseTag, assetName, alreadyDownloaded: true };
    }
    return {
      ok: false,
      installFolder: normalizedInstallFolder,
      error: `${normalizedInstallFolder} already exists, but it has no ${executableName(spec, isWindows)} in it. Delete it, or select another folder.`
    };
  }

  const tempFolder = fs.mkdtempSync(path.join(destinationFolder, `.klive-${spec.folder}-`));
  const tempInstallFolder = path.join(tempFolder, "install");
  const downloadFile = path.join(tempFolder, sanitizePathSegment(assetName));

  try {
    fs.mkdirSync(tempInstallFolder, { recursive: true });
    const { bytes: downloadedBytes, sha256 } = await downloadToFile(fetcher, request.asset.downloadUrl, downloadFile, {
      userAgent: userAgent(spec),
      what: `${spec.name} release`
    });
    if (request.asset.size > 0 && downloadedBytes !== request.asset.size) {
      return {
        ok: false,
        installFolder: normalizedInstallFolder,
        releaseTag,
        assetName,
        error: `Downloaded ${downloadedBytes} bytes, expected ${request.asset.size}.`
      };
    }

    if (spec.checksumsFile) {
      const sumsUrl = request.asset.downloadUrl.replace(/[^/]*$/, spec.checksumsFile);
      const sumsFile = path.join(tempFolder, "checksums");
      await downloadToFile(fetcher, sumsUrl, sumsFile, { userAgent: userAgent(spec), what: `${spec.name} checksums` });
      if (checksumOf(fs.readFileSync(sumsFile, "utf8"), assetName) !== sha256.toLowerCase()) {
        return {
          ok: false,
          installFolder: normalizedInstallFolder,
          releaseTag,
          assetName,
          error: `The downloaded file does not match its checksum in ${spec.checksumsFile}.`
        };
      }
    }

    prepareDownloadedAsset(spec, downloadFile, assetName, tempInstallFolder, isWindows);
    const executablePath = findExecutable(spec, tempInstallFolder, isWindows);
    if (!executablePath) {
      return {
        ok: false,
        installFolder: normalizedInstallFolder,
        releaseTag,
        assetName,
        error: `Downloaded asset does not contain an ${spec.name} executable.`
      };
    }

    if (!isWindows) {
      fs.chmodSync(executablePath, 0o755);
    }

    fs.mkdirSync(path.dirname(installFolder), { recursive: true });
    fs.renameSync(tempInstallFolder, installFolder);
    const finalExecutablePath = path.join(
      installFolder,
      path.relative(tempInstallFolder, executablePath)
    );
    const probe = probeToolPath(spec, finalExecutablePath, isWindows);
    return {
      ...probe,
      releaseTag,
      assetName
    };
  } catch (err: any) {
    return {
      ok: false,
      installFolder: normalizedInstallFolder,
      releaseTag,
      assetName,
      error: err?.message ?? String(err)
    };
  } finally {
    fs.rmSync(tempFolder, { recursive: true, force: true });
    // --- A failed download leaves nothing behind
    if (createsFolder && !fs.readdirSync(destinationFolder).length) fs.rmdirSync(destinationFolder);
  }
}

export async function validateToolExecutable(
  spec: ExternalToolSpec,
  executablePath: string
): Promise<ToolProbeResult> {
  const probe = probeToolPath(spec, executablePath);
  if (!probe.ok || !probe.executablePath) {
    return probe;
  }

  const tempFolder = fs.mkdtempSync(path.join(os.tmpdir(), `klive-${spec.folder}-`));

  try {
    const { stdout, stderr, error } = await spec.smokeTest(probe.executablePath, tempFolder);
    if (error) return { ...probe, ok: false, stdout, stderr, error };
    const version = await readToolVersion(probe.executablePath);
    const problem = spec.versionProblem?.(version);
    return problem
      ? { ...probe, ok: false, version, stdout, stderr, error: problem }
      : { ...probe, ok: true, version, stdout, stderr };
  } catch (err: any) {
    return {
      ...probe,
      ok: false,
      error: err?.message ?? String(err)
    };
  } finally {
    fs.rmSync(tempFolder, { recursive: true, force: true });
  }
}

function validateDownloadRequest(spec: ExternalToolSpec, request: ToolReleaseDownloadRequest): string | undefined {
  if (!request || typeof request !== "object") {
    return `Invalid ${spec.name} download request.`;
  }
  if (!request.releaseTag?.trim()) {
    return `${spec.name} release tag is required.`;
  }
  if (!request.destinationFolder?.trim()) {
    return "Destination folder is required.";
  }
  if (!request.asset?.name?.trim() || !request.asset?.downloadUrl?.trim()) {
    return `${spec.name} release asset is required.`;
  }
  return undefined;
}

/** A file's SHA-256 in a `sha256sum` listing, in lower case; undefined when the listing has no such file. */
function checksumOf(listing: string, fileName: string): string | undefined {
  for (const line of listing.split(/\r?\n/)) {
    const match = /^([0-9a-f]{64})\s+\*?(.+?)\s*$/i.exec(line);
    if (match && match[2].replace(/^.*[\\/]/, "") === fileName) return match[1].toLowerCase();
  }
  return undefined;
}

function prepareDownloadedAsset(
  spec: ExternalToolSpec,
  downloadFile: string,
  assetName: string,
  installFolder: string,
  isWindows: boolean
): void {
  const lowerName = assetName.toLowerCase();
  if (lowerName.endsWith(".zip") || lowerName.endsWith(".tar.gz") || lowerName.endsWith(".tgz")) {
    // --- The download keeps the asset's name (and so its extension), which the helper dispatches on
    extractArchive(downloadFile, installFolder, { applyModes: !isWindows });
    return;
  }

  fs.copyFileSync(downloadFile, safeJoin(installFolder, executableName(spec, isWindows)));
}

function findExecutable(spec: ExternalToolSpec, folder: string, isWindows: boolean): string | undefined {
  const expectedName = executableName(spec, isWindows).toLowerCase();
  const queue = [folder];

  while (queue.length > 0) {
    const currentFolder = queue.shift()!;
    for (const entry of fs.readdirSync(currentFolder, { withFileTypes: true })) {
      const entryPath = path.join(currentFolder, entry.name);
      if (entry.isDirectory()) {
        queue.push(entryPath);
      } else if (entry.isFile() && entry.name.toLowerCase() === expectedName) {
        return entryPath;
      }
    }
  }

  return undefined;
}

function sanitizePathSegment(value: string): string {
  return value.trim().replace(/[^a-zA-Z0-9._-]+/g, "_") || "release";
}

function mapGithubRelease(
  spec: ExternalToolSpec,
  release: GithubRelease,
  targetPlatform: ToolReleasePlatform,
  targetArch: ToolReleaseArch
): ToolRelease | undefined {
  const tagName = readOptionalString(release.tag_name);
  if (!tagName) return undefined;

  const assets = Array.isArray(release.assets)
    ? release.assets
        .map((asset) =>
          mapGithubReleaseAsset(spec, asset as GithubReleaseAsset, targetPlatform, targetArch)
        )
        .filter((asset): asset is ToolReleaseAsset => !!asset)
    : [];

  return {
    tagName,
    name: readOptionalString(release.name) || tagName,
    prerelease: release.prerelease === true,
    publishedAt: readOptionalString(release.published_at),
    htmlUrl: readOptionalString(release.html_url),
    assets,
    compatibleAssets: assets.filter((asset) => asset.compatible)
  };
}

function mapGithubReleaseAsset(
  spec: ExternalToolSpec,
  asset: GithubReleaseAsset,
  targetPlatform: ToolReleasePlatform,
  targetArch: ToolReleaseArch
): ToolReleaseAsset | undefined {
  const name = readOptionalString(asset.name);
  const downloadUrl = readOptionalString(asset.browser_download_url);
  if (!name || !downloadUrl || spec.isToolAsset?.(name) === false) return undefined;

  const kind = classifyAssetKind(name);
  const platform = classifyAssetPlatform(name);
  const arch = classifyAssetArch(name);
  return {
    name,
    downloadUrl,
    size: typeof asset.size === "number" ? asset.size : 0,
    kind,
    platform,
    arch,
    compatible: kind === "binary" && isCompatibleAsset(platform, arch, targetPlatform, targetArch)
  };
}

// --- Source archives ("...-src.tar.xz", "..._1.24.0+dfsg.orig.tar.xz") need a
// --- compiler, so they can never satisfy the integration.
function classifyAssetKind(assetName: string): ToolReleaseAssetKind {
  const name = assetName.toLowerCase();
  if (/(-src\.|\.orig\.|[-_.]sources?[-_.])/.test(name) || /\.tar\.xz$/.test(name)) {
    return "source";
  }
  return "binary";
}

function classifyAssetPlatform(assetName: string): ToolReleasePlatform {
  const name = assetName.toLowerCase();
  if (/(^|[^a-z])(win|windows|mingw|msvc)([^a-z]|$)/.test(name) || name.endsWith(".exe")) {
    return "windows";
  }
  if (/(^|[^a-z])(macos|darwin|osx|mac)([^a-z]|$)/.test(name)) {
    return "macos";
  }
  if (/(^|[^a-z])linux([^a-z]|$)/.test(name)) {
    return "linux";
  }
  return "unknown";
}

function classifyAssetArch(assetName: string): ToolReleaseArch {
  const name = assetName.toLowerCase();
  if (/(^|[^a-z0-9])(arm64|aarch64)([^a-z0-9]|$)/.test(name)) {
    return "arm64";
  }
  if (/(^|[^a-z0-9])(x64|x86_64|amd64)([^a-z0-9]|$)/.test(name)) {
    return "x64";
  }
  if (/(^|[^a-z0-9])(x86|i386|i686)([^a-z0-9]|$)/.test(name)) {
    return "x86";
  }
  return "unknown";
}

function isCompatibleAsset(
  platform: ToolReleasePlatform,
  arch: ToolReleaseArch,
  targetPlatform: ToolReleasePlatform,
  targetArch: ToolReleaseArch
): boolean {
  if (platform !== targetPlatform) return false;
  return arch === targetArch || arch === "unknown";
}

function getCurrentReleasePlatform(): ToolReleasePlatform {
  switch (process.platform) {
    case "win32":
      return "windows";
    case "darwin":
      return "macos";
    case "linux":
      return "linux";
    default:
      return "unknown";
  }
}

function getCurrentReleaseArch(): ToolReleaseArch {
  switch (process.arch) {
    case "x64":
      return "x64";
    case "arm64":
      return "arm64";
    case "ia32":
      return "x86";
    default:
      return "unknown";
  }
}

function compareReleasesByPublishedAtDesc(left: ToolRelease, right: ToolRelease): number {
  return Date.parse(right.publishedAt || "0") - Date.parse(left.publishedAt || "0");
}

function readOptionalString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function getPathExecutableNames(executable: string, isWindows: boolean, pathExt: string): string[] {
  if (!isWindows) {
    return [executable];
  }

  const extensions = pathExt
    .split(";")
    .map((extension) => extension.trim().toLowerCase())
    .filter(Boolean);
  const normalizedExtensions = extensions.length > 0 ? extensions : [".exe", ".cmd", ".bat", ".com"];
  const names = [`${executable}.exe`, executable];
  for (const extension of normalizedExtensions) {
    const suffix = extension.startsWith(".") ? extension : `.${extension}`;
    names.push(`${executable}${suffix}`);
  }

  return Array.from(new Set(names));
}

function stripPathEntryQuotes(pathEntry: string): string {
  return pathEntry.trim().replace(/^"(.*)"$/, "$1");
}

function isUsablePathExecutable(executablePath: string, isWindows: boolean): boolean {
  try {
    if (!fs.existsSync(executablePath) || !fs.statSync(executablePath).isFile()) {
      return false;
    }
    if (!isWindows) {
      fs.accessSync(executablePath, fs.constants.X_OK);
    }
    return true;
  } catch {
    return false;
  }
}

// --- A banner can be long ("SjASMPlus Z80 Cross-Assembler v1.21.0 (https://...)").
// --- Keep just the version so it fits one line in the dialog and stays usable as
// --- stored metadata.
function compactVersion(banner: string): string {
  const version = /\bv?\d+\.\d+(?:\.\d+)?\b/.exec(banner);
  if (version) {
    return version[0].startsWith("v") ? version[0] : `v${version[0]}`;
  }
  return banner.replace(/\s*\(https?:\/\/[^)]*\)\s*$/, "").trim();
}

// --- Appends the first real diagnostic line the tool printed, so a failure
// --- explains itself instead of showing only an exit code.
export function describeFailure(summary: string, stdout: string, stderr: string, banner = /^$/): string {
  const detail = [stderr, stdout]
    .flatMap((output) => (output ?? "").split(/\r?\n/))
    .map((line) => line.trim())
    .find((line) => line && !banner.test(line));
  return detail ? `${summary}: ${detail}` : `${summary}.`;
}

async function readToolVersion(executablePath: string): Promise<string | undefined> {
  try {
    for (const args of [["--version"], ["-version"]]) {
      const result = await execa(executablePath, args, {
        reject: false,
        timeout: 5_000
      });
      const output = [result.stdout, result.stderr].filter(Boolean).join("\n").trim();
      if (result.exitCode === 0 && output) {
        return compactVersion(output.split(/\r?\n/)[0].trim());
      }
    }
  } catch {
    // Version detection is metadata only; the smoke compile above is the real validation.
  }
  return undefined;
}
