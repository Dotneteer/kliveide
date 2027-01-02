import { parentPort, workerData } from "worker_threads";

import type { NextDistroProgress } from "@common/zxnext/nextDistribution";
import { toDistroError } from "./distroError";
import { runImageJob, type ImageJob } from "./imageJob";
import type { DistroWorkerMessage } from "./runDistroWorker";

/*
 * The worker that makes and checks distribution images, so the windows stay live. Cancelling terminates
 * it: the files it writes are `.partial` ones the main process deletes.
 */

const post = (message: DistroWorkerMessage) => parentPort?.postMessage(message);

let last = 0;
function report(progress: NextDistroProgress): void {
  // --- Thousands of files: a few messages a second are enough, and the last one
  const now = Date.now();
  if (now - last < 50 && progress.done < progress.total) return;
  last = now;
  post({ kind: "progress", progress });
}

runImageJob(workerData as ImageJob, { onProgress: report }).then(
  () => post({ kind: "done" }),
  (err) => {
    const { kind, message, detail } = toDistroError(err, "failed");
    post({ kind: "failed", error: { kind, message, detail } });
  }
);
