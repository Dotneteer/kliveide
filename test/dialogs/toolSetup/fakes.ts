import { vi, type Mock } from "vitest";

import type {
  ToolProbeResult,
  ToolRelease,
  ToolReleaseAsset,
  ToolReleaseListResult
} from "@common/messaging/ToolIntegration";
import { ToolSetupController } from "@renderer/appIde/dialogs/toolSetup/ToolSetupController";
import {
  initialState,
  type ToolSetupEnvironment,
  type ToolSetupEvent,
  type ToolSetupState
} from "@renderer/appIde/dialogs/toolSetup/ToolSetupModel";
import type { ToolSetupIntent } from "@renderer/appIde/dialogs/toolSetup/ToolSetupIntents";
import type {
  ToolSetupPorts,
  ToolSetupServicePort
} from "@renderer/appIde/dialogs/toolSetup/ToolSetupPorts";
import {
  selectViewModel,
  type ToolSetupViewModel
} from "@renderer/appIde/dialogs/toolSetup/ToolSetupViewModel";
import { getPathFolder } from "@utils/path-compare";

import { harnessFor, type ControllerHarness } from "../../mvc/ControllerHarness";
import { deepMerge, type DeepPartial } from "../../mvc/fixtures";

// --- Re-exported so a suite imports its whole fixture vocabulary from one file.
export { deepMerge };
export type { DeepPartial };

/**
 * Fixture builders for the tool setup dialog tests (they set up SJASMPLUS unless they say otherwise).
 *
 * Every builder deep-merges an override onto a sensible default, so a test
 * names only the field it is actually about.
 */

// ─── Environment ─────────────────────────────────────────────────────────────

export const NO_INSTALL: ToolSetupEnvironment = {
  tool: "sjasmplus",
  isWindows: false,
  isKliveProject: false,
  configured: { source: "none" }
};

export const CONFIGURED_INSTALL: ToolSetupEnvironment = {
  tool: "sjasmplus",
  isWindows: false,
  isKliveProject: false,
  configured: {
    source: "user",
    installFolder: "/tools/sjasmplus",
    executablePath: "/tools/sjasmplus/sjasmplus",
    version: "v1.24.0"
  }
};

export const anEnv = (over?: DeepPartial<ToolSetupEnvironment>): ToolSetupEnvironment =>
  deepMerge(NO_INSTALL, over);

export const aConfiguredEnv = (over?: DeepPartial<ToolSetupEnvironment>): ToolSetupEnvironment =>
  deepMerge(CONFIGURED_INSTALL, over);

// ─── State ───────────────────────────────────────────────────────────────────

export const aState = (
  over?: DeepPartial<ToolSetupState>,
  env: ToolSetupEnvironment = NO_INSTALL
): ToolSetupState => deepMerge(initialState(env), over);

export const aConfiguredState = (over?: DeepPartial<ToolSetupState>): ToolSetupState =>
  aState(over, CONFIGURED_INSTALL);

// --- Derived from a real state, so a field the model gains cannot be missed
// --- here; the override names only what the test is about.
export const aViewModel = (
  over?: DeepPartial<ToolSetupViewModel>,
  state: ToolSetupState = aState()
): ToolSetupViewModel => deepMerge(selectViewModel(state), over);

// ─── Probe results ───────────────────────────────────────────────────────────

export const okProbe = (executablePath: string, version?: string): ToolProbeResult => ({
  ok: true,
  executablePath,
  installFolder: getPathFolder(executablePath),
  version
});

export const failProbe = (executablePath: string, error: string): ToolProbeResult => ({
  ok: false,
  executablePath,
  installFolder: getPathFolder(executablePath),
  error
});

// ─── Releases ────────────────────────────────────────────────────────────────

export function anAsset(over?: Partial<ToolReleaseAsset>): ToolReleaseAsset {
  return {
    name: "sjasmplus-1.24.0.win.zip",
    downloadUrl: "https://github.com/z00m128/sjasmplus/releases/download/v1.24.0/sjasmplus.zip",
    size: 2048,
    kind: "binary",
    platform: "windows",
    arch: "x64",
    compatible: true,
    ...over
  };
}

export function aRelease(
  tagName: string,
  over?: Partial<ToolRelease>
): ToolRelease {
  const asset = anAsset();
  return {
    tagName,
    name: tagName,
    prerelease: false,
    publishedAt: "2026-01-01T00:00:00Z",
    htmlUrl: `https://github.com/z00m128/sjasmplus/releases/tag/${tagName}`,
    assets: [asset],
    compatibleAssets: [asset],
    ...over
  };
}

export function aReleaseList(
  over?: Partial<ToolReleaseListResult>
): ToolReleaseListResult {
  const release = aRelease("v1.24.0");
  return {
    releases: [release],
    suggestedRelease: release,
    suggestedAsset: release.assets[0],
    targetPlatform: "windows",
    ...over
  };
}


// ─── Ports ───────────────────────────────────────────────────────────────────

export type ToolSetupFakePorts = {
  files: { pickFile: Mock; pickFolder: Mock };
  confirm: { confirm: Mock };
  close: { close: Mock };
  service: Record<keyof ToolSetupServicePort, Mock>;
};

export type ToolSetupHarnessOptions = {
  env?: DeepPartial<ToolSetupEnvironment>;
  // --- Start from a configured install rather than an empty one.
  configured?: boolean;
  // --- Per-method overrides; anything omitted keeps a working default.
  service?: Partial<ToolSetupServicePort>;
  // --- What the pickers return; undefined means the user dismissed them.
  pickFile?: string;
  pickFolder?: string;
  // --- The answer the discard prompt gets.
  confirm?: boolean;
};

export function fakeToolSetupPorts(over: ToolSetupHarnessOptions = {}): ToolSetupFakePorts {
  const service = over.service ?? {};
  return {
    files: {
      pickFile: vi.fn(async () => over.pickFile),
      pickFolder: vi.fn(async () => over.pickFolder)
    },
    confirm: { confirm: vi.fn(async () => over.confirm ?? true) },
    close: { close: vi.fn() },
    // --- Defaults describe a healthy, boring system: a path probes and
    // --- validates as itself, PATH holds nothing, GitHub lists nothing.
    service: {
      probePath: vi.fn(service.probePath ?? (async (path: string) => okProbe(path))),
      getPathSuggestions: vi.fn(service.getPathSuggestions ?? (async () => [])),
      getDefaultDownloadFolder: vi.fn(service.getDefaultDownloadFolder ?? (async () => "")),
      listReleases: vi.fn(
        service.listReleases ??
          (async (): Promise<ToolReleaseListResult> => ({
            releases: [],
            targetPlatform: "windows"
          }))
      ),
      downloadRelease: vi.fn(
        service.downloadRelease ?? (async () => ({ ok: false, error: "Download not mocked." }))
      ),
      validateExecutable: vi.fn(
        service.validateExecutable ?? (async (path: string) => okProbe(path))
      ),
      apply: vi.fn(service.apply ?? (async () => undefined))
    }
  };
}

export type ToolSetupHarness = ControllerHarness<
  ToolSetupState,
  ToolSetupIntent,
  ToolSetupEvent,
  ToolSetupViewModel
> & {
  ports: ToolSetupFakePorts;
  env: ToolSetupEnvironment;
};

/**
 * Builds a controller over fake ports without opening it. Use this when the
 * opening sequence itself is what the test is about.
 */
export function createToolSetupDialog(over: ToolSetupHarnessOptions = {}): ToolSetupHarness {
  const ports = fakeToolSetupPorts(over);
  const env = over.configured ? aConfiguredEnv(over.env) : anEnv(over.env);
  const controller = new ToolSetupController(ports as unknown as ToolSetupPorts, env);
  // --- Never spread the harness: `state`, `vm` and `events` are live getters.
  return harnessFor(controller, { ports, env });
}

/**
 * Builds a controller and runs the opening sequence — where every test about
 * later interactions should start, because that is what the user sees.
 */
export async function openToolSetupDialog(
  over: ToolSetupHarnessOptions = {}
): Promise<ToolSetupHarness> {
  const harness = createToolSetupDialog(over);
  await harness.dispatch({ type: "opened" });
  return harness;
}
