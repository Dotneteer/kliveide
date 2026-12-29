export type ToolIntegrationScope = "user" | "project";

export type ToolReleasePlatform = "windows" | "macos" | "linux" | "unknown";

export type ToolReleaseArch = "x64" | "arm64" | "x86" | "unknown";

// --- "source" marks the source archives upstream ships alongside binaries; they
// --- hold C++ sources, not a runnable assembler.
export type ToolReleaseAssetKind = "binary" | "source";

export type ToolReleaseAsset = {
  name: string;
  downloadUrl: string;
  size: number;
  kind: ToolReleaseAssetKind;
  platform: ToolReleasePlatform;
  arch: ToolReleaseArch;
  compatible: boolean;
};

export type ToolRelease = {
  tagName: string;
  name: string;
  prerelease: boolean;
  publishedAt: string;
  htmlUrl: string;
  assets: ToolReleaseAsset[];
  compatibleAssets: ToolReleaseAsset[];
};

export type ToolReleaseListRequest = {
  includePrereleases?: boolean;
};

export type ToolReleaseListResult = {
  releases: ToolRelease[];
  suggestedRelease?: ToolRelease;
  suggestedAsset?: ToolReleaseAsset;
  // --- The platform the compatibility check ran against, so the UI can explain
  // --- why a release offers nothing usable here.
  targetPlatform: ToolReleasePlatform;
};

export type ToolReleaseDownloadRequest = {
  releaseTag: string;
  asset: ToolReleaseAsset;
  destinationFolder: string;
};

export type ToolProbeResult = {
  ok: boolean;
  executablePath?: string;
  installFolder?: string;
  version?: string;
  stdout?: string;
  stderr?: string;
  error?: string;
};

export type ToolReleaseDownloadResult = ToolProbeResult & {
  releaseTag?: string;
  assetName?: string;
  // --- The release was already in the folder, so nothing was downloaded
  alreadyDownloaded?: boolean;
};

export type ToolIntegrationApplyRequest = {
  scope: ToolIntegrationScope;
  installFolder: string;
  executablePath: string;
  version?: string;
};
