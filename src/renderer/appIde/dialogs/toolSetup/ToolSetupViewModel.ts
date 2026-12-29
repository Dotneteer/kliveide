import type {
  ToolIntegrationScope,
  ToolProbeResult,
  ToolRelease,
  ToolReleaseAsset,
  ToolReleaseListResult
} from "@common/messaging/ToolIntegration";
import { t } from "@common/i18n/i18n";
import type { MessageKey } from "@common/i18n/keys.generated";
import type { ConfirmRequest } from "@mvc/dialogs/DialogPorts";
import { EXTERNAL_TOOLS } from "@common/tools/externalTools";
import { isSamePath } from "@utils/path-compare";

import {
  CANDIDATE_REJECTED_MESSAGE,
  CONFIGURED_FAILED_MESSAGE,
  MODEL_MESSAGE_KEYS,
  REPLACEMENT_READY_MESSAGE,
  hasOnlineReleases,
  isDownloadFailure,
  releaseOptionsOf,
  usableAssetsOf,
  type BusyState,
  type SetupMode,
  type SettingsScope,
  type ToolSetupState
} from "./ToolSetupModel";

// ─── View model shape ────────────────────────────────────────────────────────

export type StatusBadge = "none" | "passed" | "failed";

export type StatusDetail = {
  kind: "note" | "error" | "version";
  text: string;
};

export type StatusViewModel =
  | { kind: "none"; text: string; hint: string }
  | {
      kind: "configured";
      badge: StatusBadge;
      badgeLabel: string;
      badgeTitle: string;
      executablePath?: string;
      headline: string;
      scopeLabel: string;
      detail: StatusDetail;
      detailTitle?: string;
    };

export type OptionViewModel = { value: string; label: string };

// --- A string discriminant, not a boolean: this project compiles with
// --- `strictNullChecks: false`, under which TypeScript does not narrow a union
// --- on a boolean-literal discriminant.
export type OnlineViewModel =
  | { kind: "unavailable"; repositoryUrl: string; repositoryLabel: string }
  | {
      kind: "available";
      releases: OptionViewModel[];
      selectedTag: string;
      releaseSelectDisabled: boolean;
      assets: OptionViewModel[];
      selectedAssetName: string;
      assetSelectDisabled: boolean;
      includePrereleases: boolean;
      prereleasesDisabled: boolean;
      refreshDisabled: boolean;
      downloadFolder?: string;
      downloadEnabled: boolean;
      statusText: string;
      statusFailed: boolean;
    };

export type ToolSetupViewModel = {
  /** The tool's name, for the texts the view shows itself. */
  tool: string;
  status: StatusViewModel;
  scopeChoice: {
    value: ToolIntegrationScope;
    projectEnabled: boolean;
    disabled: boolean;
    note?: string;
  };
  source: {
    mode: SetupMode;
    disabled: boolean;
    local: { suggestions: string[] };
    online: OnlineViewModel;
  };
  apply: {
    candidatePath?: string;
    validationLabel: string;
    message: string;
    messageTitle: string;
    tone: "none" | "passed" | "failed";
  };
  buttons: { applyEnabled: boolean; testEnabled: boolean; busy: boolean };
  // --- Anything Apply would still change: a different executable than the one
  // --- in use, or the same one destined for a different scope. Read by the
  // --- controller to decide whether closing needs a confirmation.
  hasPendingChanges: boolean;
};

// ─── Selector ────────────────────────────────────────────────────────────────

// --- The model stores its own messages as keys and outside text (an error a
// --- service reported) as it came; only the keys are translated.
export function displayText(message: string, tool: string): string {
  return message && MODEL_MESSAGE_KEYS.has(message) ? t(message as MessageKey, { tool }) : message;
}

export function selectViewModel(state: ToolSetupState): ToolSetupViewModel {
  const { candidate, validation, busy, env } = state;
  const tool = EXTERNAL_TOOLS[env.tool].name;
  const canApply =
    !!validation?.ok && !!candidate?.installFolder && !!candidate?.executablePath && !busy;

  return {
    tool,
    status: selectStatus(state),
    scopeChoice: {
      value: state.scope,
      projectEnabled: env.isKliveProject,
      disabled: !!busy,
      note: env.isKliveProject ? undefined : t("dialog.toolSetup.scope.noProject")
    },
    source: {
      mode: state.setupMode,
      disabled: !!busy,
      local: {
        suggestions: state.pathSuggestions
          .map((suggestion) => suggestion.executablePath)
          .filter((path): path is string => !!path)
      },
      online: selectOnline(state)
    },
    apply: {
      candidatePath: candidate?.executablePath,
      validationLabel: isDownloadFailure(state)
        ? t("dialog.toolSetup.validation.downloadFailed")
        : formatValidation(validation, busy),
      message: displayText(state.message, tool) || nextStepHint(candidate, validation, busy),
      // --- The tooltip carries the real message only; a fallback hint is
      // --- already fully visible.
      messageTitle: displayText(state.message, tool),
      tone: isDownloadFailure(state) || (validation && !validation.ok) ? "failed" : validation?.ok && !busy ? "passed" : "none"
    },
    buttons: {
      applyEnabled: canApply,
      testEnabled: !!candidate?.executablePath && !busy,
      busy: !!busy
    },
    hasPendingChanges: selectHasPendingChanges(state)
  };
}

export function selectHasPendingChanges(state: ToolSetupState): boolean {
  return (
    !!state.candidate?.executablePath &&
    (!isConfiguredCandidate(state) || state.scope !== state.initialScope)
  );
}

function isConfiguredCandidate(state: ToolSetupState): boolean {
  return isSamePath(
    state.candidate?.executablePath,
    state.env.configured.executablePath,
    state.env.isWindows
  );
}

/**
 * The status block reports on the configured executable, while the "To apply"
 * block reports on whatever the user just tested. When those two verdicts
 * disagree, this block drops its own badge and says what the newer one means
 * for the setup instead: a badge next to a contradicting result reads as a
 * verdict on that result.
 */
export function selectStatusBadge(state: ToolSetupState): StatusBadge {
  if (statusNoteOf(state)) return "none";
  if (state.statusCheck === "passed") return "passed";
  if (state.statusCheck === "failed") return "failed";
  return "none";
}

function statusNoteOf(state: ToolSetupState): string {
  const { validation, candidate, statusCheck } = state;
  const testedAnother =
    !!validation && !!candidate?.executablePath && !isConfiguredCandidate(state);
  if (!testedAnother) return "";
  // --- A working executable is one Apply away, so the old failure is no longer
  // --- what the user has to act on.
  if (statusCheck === "failed" && validation!.ok) return t(REPLACEMENT_READY_MESSAGE);
  // --- The tested executable is unusable, so nothing is going to change; saying
  // --- so is more useful than a success badge for a setup nobody asked about.
  if (statusCheck === "passed" && !validation!.ok) return t(CANDIDATE_REJECTED_MESSAGE);
  return "";
}

function selectStatus(state: ToolSetupState): StatusViewModel {
  const { configured } = state.env;
  if (configured.source === "none") {
    return {
      kind: "none",
      text: t(EXTERNAL_TOOLS[state.env.tool].noneText),
      hint: t(EXTERNAL_TOOLS[state.env.tool].noneHint)
    };
  }

  const tool = EXTERNAL_TOOLS[state.env.tool].name;
  const badge = selectStatusBadge(state);
  const note = statusNoteOf(state);
  const error = displayText(state.statusError, tool) || t(CONFIGURED_FAILED_MESSAGE, { tool });

  return {
    kind: "configured",
    badge,
    badgeLabel:
      badge === "failed"
        ? t("dialog.toolSetup.status.badgeNotUsable", { tool })
        : t("dialog.toolSetup.status.badgeSetUp", { tool }),
    badgeTitle: badge === "failed" ? error : t("dialog.toolSetup.status.badgeSetUpTitle", { tool }),
    executablePath: configured.executablePath,
    headline:
      state.statusCheck === "failed"
        ? t("dialog.toolSetup.status.notWorking")
        : t("dialog.toolSetup.status.configured"),
    scopeLabel: formatScope(configured.source),
    // --- What the newer verdict means comes first, then the reason this setup
    // --- is broken; the version is only worth the room when neither of those
    // --- has anything to say.
    detail: note
      ? { kind: "note", text: note }
      : state.statusCheck === "failed"
        ? { kind: "error", text: error }
        : { kind: "version", text: configured.version ?? t("dialog.toolSetup.status.versionUnknown") },
    detailTitle: note || displayText(state.statusError, tool) || undefined
  };
}

function selectOnline(state: ToolSetupState): OnlineViewModel {
  if (!hasOnlineReleases(state.env)) {
    const { repositoryUrl } = EXTERNAL_TOOLS[state.env.tool];
    return {
      kind: "unavailable",
      repositoryUrl,
      repositoryLabel: repositoryUrl.replace("https://", "")
    };
  }

  const { releases } = state;
  const options = releaseOptionsOf(releases.list);
  const selectedRelease = options.find((release) => release.tagName === releases.selectedTag);
  const assetOptions = usableAssetsOf(selectedRelease);
  const selectedAsset =
    assetOptions.find((asset) => asset.name === releases.selectedAssetName) ?? assetOptions[0];

  return {
    kind: "available",
    releases: options.map((release) => ({
      value: release.tagName,
      label: formatReleaseLabel(release, releases.list?.targetPlatform)
    })),
    selectedTag: releases.selectedTag,
    releaseSelectDisabled: releases.busy || options.length === 0,
    assets: assetOptions.map((asset) => ({
      value: asset.name,
      label: formatAssetLabel(asset)
    })),
    selectedAssetName: selectedAsset?.name ?? "",
    assetSelectDisabled: releases.busy || assetOptions.length === 0,
    includePrereleases: releases.includePrereleases,
    prereleasesDisabled: releases.busy,
    refreshDisabled: releases.busy,
    downloadFolder: state.downloadFolder || undefined,
    downloadEnabled:
      state.setupMode === "online" &&
      !!selectedRelease &&
      !!selectedAsset &&
      !!state.downloadFolder &&
      !releases.busy &&
      !state.busy,
    statusText: formatReleaseStatus(EXTERNAL_TOOLS[state.env.tool].name, releases.busy, releases.error, releases.list, options),
    statusFailed: !!releases.error
  };
}

// --- The question asked before an unapplied selection is dropped.
export function discardConfirmRequest(state: ToolSetupState): ConfirmRequest {
  return {
    title: t("dialog.toolSetup.discard.title", { tool: EXTERNAL_TOOLS[state.env.tool].name }),
    lines: [t("dialog.toolSetup.discard.notApplied")],
    code: state.candidate?.executablePath ?? "",
    linesAfterCode: [t("dialog.toolSetup.discard.unchanged", { tool: EXTERNAL_TOOLS[state.env.tool].name })],
    confirmLabel: t("dialog.toolSetup.discard.confirm"),
    cancelLabel: t("dialog.toolSetup.discard.keepEditing"),
    danger: true
  };
}

// ─── Formatting ──────────────────────────────────────────────────────────────

export function formatScope(scope: SettingsScope): string {
  switch (scope) {
    case "project":
      return t("dialog.toolSetup.scope.project");
    case "user":
      return t("dialog.toolSetup.scope.user");
    default:
      return t("dialog.toolSetup.scope.none");
  }
}

export function formatValidation(
  validation: ToolProbeResult | undefined,
  busy: BusyState
): string {
  switch (busy) {
    case "probe":
      return t("dialog.toolSetup.validation.probing");
    case "download":
      return t("dialog.toolSetup.validation.downloading");
    case "validate":
      return t("dialog.toolSetup.validation.testing");
    case "apply":
      return t("dialog.toolSetup.validation.saving");
    default:
      if (!validation) return t("dialog.toolSetup.validation.notTested");
      return validation.ok
        ? t("dialog.toolSetup.validation.passed")
        : t("dialog.toolSetup.validation.failed");
  }
}

// --- Tells the user what to do next whenever there is no message to show.
export function nextStepHint(
  candidate: ToolProbeResult | undefined,
  validation: ToolProbeResult | undefined,
  busy: BusyState
): string {
  if (busy) return "";
  if (!candidate?.executablePath) return t("dialog.toolSetup.hint.pickExecutable");
  if (!validation) return t("dialog.toolSetup.hint.testAgain");
  return "";
}

const PLATFORM_NAMES: Record<string, string> = {
  windows: "Windows",
  macos: "macOS",
  linux: "Linux"
};

export function formatReleaseStatus(
  tool: string,
  releaseBusy: boolean,
  releaseError: string,
  releaseList: ToolReleaseListResult | undefined,
  releaseOptions: ToolRelease[]
): string {
  if (releaseBusy) return t("dialog.toolSetup.releases.checking");
  if (releaseError) return releaseError;
  if (!releaseList) return t("dialog.toolSetup.releases.notChecked");
  if (releaseOptions.length === 0) return t("dialog.toolSetup.releases.noneFound");
  const suggestedRelease = releaseOptions.find((release) => release.compatibleAssets.length > 0);
  if (suggestedRelease) return t("dialog.toolSetup.releases.suggested", { tag: suggestedRelease.tagName });

  // --- The releases hold nothing for this system. Say what to do instead.
  const platform = PLATFORM_NAMES[releaseList.targetPlatform];
  return platform
    ? t("dialog.toolSetup.releases.noBinaryFor", { tool, platform })
    : t("dialog.toolSetup.releases.noBinary");
}

export function formatReleaseLabel(release: ToolRelease, targetPlatform?: string): string {
  const args = {
    tag: release.tagName,
    prerelease: release.prerelease ? "yes" : "no",
    count: release.compatibleAssets.length
  };
  const platform = targetPlatform && PLATFORM_NAMES[targetPlatform];
  return platform
    ? t("dialog.toolSetup.release.label", { ...args, platform })
    : t("dialog.toolSetup.release.labelThisSystem", args);
}

export function formatAssetLabel(asset: ToolReleaseAsset): string {
  const content = describeAssetContent(asset);
  return asset.size > 0
    ? t("dialog.toolSetup.asset.labelWithSize", {
        name: asset.name,
        content,
        size: formatFileSize(asset.size)
      })
    : t("dialog.toolSetup.asset.label", { name: asset.name, content });
}

// --- Says what the file actually is, in words a user can act on.
export function describeAssetContent(asset: ToolReleaseAsset): string {
  if (asset.kind === "source") return t("dialog.toolSetup.asset.source");

  const platform = PLATFORM_NAMES[asset.platform];
  if (!platform) return t("dialog.toolSetup.asset.unrecognized");
  return asset.arch === "unknown"
    ? t("dialog.toolSetup.asset.build", { platform })
    : t("dialog.toolSetup.asset.buildWithArch", { platform, arch: asset.arch });
}

export function formatFileSize(size: number): string {
  if (size >= 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  if (size >= 1024) return `${Math.round(size / 1024)} KB`;
  return `${size} B`;
}
