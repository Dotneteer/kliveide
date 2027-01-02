import type { NextDistroProgress, NextDistroStatus } from "@common/zxnext/nextDistribution";
import type { NextRomSetId } from "@common/zxnext/romSets";
import { toDistroError } from "./distroError";

/*
 * The work the main process does for the download dialog, one job per ROM set: the dialog starts it, polls
 * its status and may cancel it. What a job does is passed in, so this is tested without a network.
 */

export type DistroJob = (options: {
  onProgress: (progress: NextDistroProgress) => void;
  signal: AbortSignal;
}) => Promise<unknown>;

type Entry = { status: NextDistroStatus; abort: AbortController; finished: Promise<void> };

export class DistroJobs {
  private readonly entries = new Map<NextRomSetId, Entry>();

  /**
   * Starts a set's job; one that runs already keeps running. After a cancel the new job waits until the old
   * one let go of its files. The returned promise settles with the job, and never rejects.
   */
  start(setId: NextRomSetId, job: DistroJob): Promise<void> {
    const current = this.entries.get(setId);
    if (current?.status.state === "running" && !current.abort.signal.aborted) return current.finished;
    const abort = new AbortController();
    const entry: Entry = { status: { state: "running" }, abort, finished: Promise.resolve() };
    this.entries.set(setId, entry);
    const run = async () => {
      try {
        await current?.finished;
        await job({
          signal: abort.signal,
          onProgress: (progress) => {
            if (entry.status.state === "running") entry.status = { state: "running", progress };
          }
        });
        entry.status = { state: "done" };
      } catch (err) {
        const { kind, message, detail } = toDistroError(err, "failed");
        entry.status =
          abort.signal.aborted || kind === "cancelled"
            ? { state: "cancelled" }
            : { state: "failed", error: { kind, message, detail } };
      }
    };
    entry.finished = run();
    return entry.finished;
  }

  status(setId: NextRomSetId): NextDistroStatus {
    return this.entries.get(setId)?.status ?? { state: "idle" };
  }

  /** Stops a running job; it leaves no unfinished file */
  cancel(setId: NextRomSetId): void {
    this.entries.get(setId)?.abort.abort();
  }
}
