import { t } from "@common/i18n/i18n";
import { formatMegabytes } from "@common/utils/megabytes";
import type { NextDistroFailure, NextDistroProgress, NextDistroStep } from "@common/zxnext/nextDistribution";
import { NEXT_ROM_SETS, type NextRomSetId } from "@common/zxnext/romSets";

import type { NextDistroSource, NextDistroState } from "./NextDistroModel";

/*
 * Everything the ZX Spectrum Next system software dialog renders, derived from state. Each display rule
 * lives here, so the tests assert it without React.
 */

export type NextDistroViewModel = {
  title: string;
  intro: string;
  damaged?: string;
  /** Shown while nothing runs; the progress takes its place during the work */
  folder?: { path: string; canUseDefault: boolean };
  progress?: { percent: number; text: string };
  /** `copyLink`: the label of the button copying the release's address, when a browser may do better */
  error?: { text: string; detail: string; copyLink?: string };
  primary: { label: string; enabled: boolean };
  /** Gone during the work: it would only crowd the footer */
  secondary: { label: string; visible: boolean };
};

/** The part of the bar each step takes: the download is nearly all of the time */
const STEPS: Record<NextDistroSource, Record<NextDistroStep, readonly [from: number, to: number]>> = {
  download: { download: [0, 90], image: [90, 94], check: [94, 97], card: [97, 100] },
  copy: { download: [0, 0], image: [0, 50], check: [50, 80], card: [80, 100] }
};

/** No speed and no time left before the download ran this long */
const ESTIMATE_AFTER_MS = 3_000;
/** A download that brought nothing for this long is stalled */
const STALLED_AFTER_MS = 30_000;

const megabytes = (bytes: number) => formatMegabytes(bytes);
const wholeMegabytes = (bytes: number) => formatMegabytes(bytes, 0);

export function selectViewModel(state: NextDistroState): NextDistroViewModel {
  const { data, phase, error } = state;
  const idle = phase !== "working";
  return {
    title: t("dialog.nextDistro.title"),
    intro: t("dialog.nextDistro.intro", {
      model: data.modelName,
      version: data.nextZxOs,
      download: wholeMegabytes(data.downloadSize),
      space: wholeMegabytes(data.spaceNeeded)
    }),
    damaged: data.damagedImage && t("dialog.nextDistro.damaged", { file: data.damagedImage }),
    folder: idle ? { path: state.folder, canUseDefault: state.folder !== data.defaultFolder } : undefined,
    progress: idle ? undefined : { percent: percentOf(state.source, state.progress), text: progressText(state) },
    error:
      phase === "failed" && error
        ? { text: errorText(error, state), detail: error.message, copyLink: copyLinkLabel(error, state) }
        : undefined,
    primary: {
      label:
        phase === "failed" && state.source === "download"
          ? t("dialog.nextDistro.tryAgain")
          : t("dialog.nextDistro.download"),
      enabled: idle
    },
    secondary: { label: t("dialog.nextDistro.useCopy"), visible: idle }
  };
}

/** The address helps when the download is what failed, not the folder or the user's file */
function copyLinkLabel(error: NextDistroFailure, state: NextDistroState): string | undefined {
  if (error.kind !== "network" && error.kind !== "http") return undefined;
  return state.urlCopied ? t("dialog.nextDistro.copied") : t("dialog.nextDistro.copyLink");
}

function percentOf(source: NextDistroSource, progress: NextDistroProgress | undefined): number {
  if (!progress) return 0;
  const [from, to] = STEPS[source][progress.step];
  // --- The download's total is approximate: it is complete only when the next step starts
  const most = progress.step === "download" ? 0.99 : 1;
  const part = progress.total > 0 ? Math.min(most, progress.done / progress.total) : 0;
  return Math.floor(from + (to - from) * part);
}

function progressText(state: NextDistroState): string {
  const { progress, now, lastDataAt } = state;
  if ((!progress || progress.step === "download") && now - lastDataAt >= STALLED_AFTER_MS) {
    return t("dialog.nextDistro.stalled");
  }
  if (!progress) return state.source === "copy" ? t("dialog.nextDistro.reading") : t("dialog.nextDistro.connecting");
  const { step, done, total } = progress;
  switch (step) {
    case "download":
      return downloadText(state, done, total);
    case "image":
      return t("dialog.nextDistro.step.image", { done: String(done), total: String(total) });
    case "check":
      return t("dialog.nextDistro.step.check", { done: String(done), total: String(total) });
    case "card":
      return t("dialog.nextDistro.step.card", { done: wholeMegabytes(done), total: wholeMegabytes(total) });
  }
}

function downloadText(state: NextDistroState, done: number, total: number): string {
  const sizes = { done: megabytes(done), total: wholeMegabytes(total) };
  const [first] = state.samples;
  const elapsed = first ? state.now - first.at : 0;
  const speed = elapsed > 0 ? ((done - first.done) * 1000) / elapsed : 0;
  if (state.now - state.startedAt < ESTIMATE_AFTER_MS || speed <= 0) {
    return t("dialog.nextDistro.step.download", sizes);
  }
  const rate = { ...sizes, speed: megabytes(speed) };
  const seconds = Math.ceil((total - done) / speed);
  if (seconds <= 0) return t("dialog.nextDistro.step.downloadSpeed", rate);
  return seconds < 60
    ? t("dialog.nextDistro.step.downloadSeconds", { ...rate, seconds: String(Math.ceil(seconds / 5) * 5) })
    : t("dialog.nextDistro.step.downloadMinutes", { ...rate, minutes: String(Math.ceil(seconds / 60)) });
}

function errorText(error: NextDistroFailure, state: NextDistroState): string {
  const { data, source } = state;
  const copied = source === "copy";
  switch (error.kind) {
    case "network":
      return t("dialog.nextDistro.error.network");
    case "http":
      return t("dialog.nextDistro.error.http", { status: String(error.detail ?? "") });
    case "wrongRelease": {
      const found = NEXT_ROM_SETS[error.detail as NextRomSetId]?.nextZxOs;
      return found
        ? t("dialog.nextDistro.error.wrongRelease", { found, version: data.nextZxOs })
        : t("dialog.nextDistro.error.wrongCopy", { version: data.nextZxOs });
    }
    case "wrongContents":
      return copied
        ? t("dialog.nextDistro.error.wrongCopy", { version: data.nextZxOs })
        : t("dialog.nextDistro.error.wrongDownload");
    case "noSpace":
      return typeof error.detail === "number"
        ? t("dialog.nextDistro.error.noSpaceSize", { size: wholeMegabytes(error.detail) })
        : t("dialog.nextDistro.error.noSpace");
    case "noPermission":
      return t("dialog.nextDistro.error.noPermission");
    case "insideApp":
      return t("dialog.nextDistro.error.insideApp");
    case "foreignFile":
      return t("dialog.nextDistro.error.foreignFile", { file: String(error.detail ?? "") });
    case "unreadable":
      return t("dialog.nextDistro.error.unreadable");
    case "cancelled":
      return t("dialog.nextDistro.error.cancelled");
    case "missing":
    case "damaged":
    case "failed":
      return t("dialog.nextDistro.error.failed");
  }
}
