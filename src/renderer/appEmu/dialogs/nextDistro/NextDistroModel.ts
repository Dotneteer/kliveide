import type {
  NextDistroDialogData,
  NextDistroFailure,
  NextDistroProgress
} from "@common/zxnext/nextDistribution";
import type { UiReducer } from "@mvc/core/types";

/*
 * The ZX Spectrum Next system software dialog: state, events and the pure reducer. It opens when a Next
 * model's distribution (System/Next with NextZXOS) is not on this computer, and gets it: downloaded from
 * SpecNext, or from a copy the user has (`dev/plans/NEXT_DISTRIBUTION_PLAN.md`, §5).
 */

/** "offer": nothing started yet; "failed": the last try failed, the user may try again */
export type NextDistroPhase = "offer" | "working" | "failed";

/** Where the release comes from */
export type NextDistroSource = "download" | "copy";

type Sample = { at: number; done: number };

export type NextDistroState = {
  data: NextDistroDialogData;
  phase: NextDistroPhase;
  folder: string;
  source: NextDistroSource;
  progress?: NextDistroProgress;
  /** The clock (ms) at the last poll, when the work started, and when data last arrived */
  now: number;
  startedAt: number;
  lastDataAt: number;
  /** The download's size over the last seconds, for its speed */
  samples: readonly Sample[];
  error?: NextDistroFailure;
  urlCopied: boolean;
};

export type NextDistroEvent =
  | { type: "folderChosen"; folder: string }
  | { type: "started"; source: NextDistroSource; now: number }
  | { type: "polled"; progress?: NextDistroProgress; now: number }
  | { type: "failed"; error: NextDistroFailure }
  | { type: "urlCopied" };

/** The speed is the average of this long */
const SAMPLE_WINDOW_MS = 5_000;

export function initialState(data: NextDistroDialogData): NextDistroState {
  return {
    data,
    phase: "offer",
    folder: data.folder,
    source: "download",
    now: 0,
    startedAt: 0,
    lastDataAt: 0,
    samples: [],
    urlCopied: false
  };
}

export const reduce: UiReducer<NextDistroState, NextDistroEvent> = (state, event) => {
  switch (event.type) {
    case "folderChosen":
      return state.folder === event.folder ? state : { ...state, folder: event.folder };
    case "started":
      return {
        ...state,
        phase: "working",
        source: event.source,
        progress: undefined,
        now: event.now,
        startedAt: event.now,
        lastDataAt: event.now,
        samples: [],
        error: undefined
      };
    case "polled": {
      if (state.phase !== "working") return state;
      const { progress, now } = event;
      const moved = progress?.step !== state.progress?.step || progress?.done !== state.progress?.done;
      const samples =
        progress?.step === "download"
          ? [...state.samples.filter(({ at }) => now - at <= SAMPLE_WINDOW_MS), { at: now, done: progress.done }]
          : [];
      return { ...state, progress, now, samples, lastDataAt: moved ? now : state.lastDataAt };
    }
    case "failed":
      return { ...state, phase: "failed", error: event.error };
    case "urlCopied":
      return state.urlCopied ? state : { ...state, urlCopied: true };
  }
};
