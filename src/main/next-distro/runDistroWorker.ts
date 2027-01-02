import fs from "fs";
import path from "path";
import { Worker } from "worker_threads";

import type { NextDistroErrorKind, NextDistroProgress } from "@common/zxnext/nextDistribution";
import { NextDistroError, cancelledError } from "./distroError";
import type { ImageJob, ImageJobOptions } from "./imageJob";

export const DISTRO_WORKER_FILE = "distroWorker";

export type DistroWorkerMessage =
  | { kind: "progress"; progress: NextDistroProgress }
  | { kind: "done" }
  | { kind: "failed"; error: { kind: NextDistroErrorKind; message: string; detail?: number | string } };

/** Runs an image job in the worker; the same contract as `runImageJob`, and settles once the worker is gone */
export async function runImageJobInWorker(
  job: ImageJob,
  options: ImageJobOptions = {},
  workerFile = path.resolve(__dirname, `${DISTRO_WORKER_FILE}.js`)
): Promise<void> {
  if (options.signal?.aborted) throw cancelledError();
  if (!fs.existsSync(workerFile)) throw new NextDistroError("failed", `Worker script not found: ${workerFile}`);
  const worker = new Worker(workerFile, { workerData: job });
  const cancel = () => void worker.terminate();
  options.signal?.addEventListener("abort", cancel, { once: true });
  let result: DistroWorkerMessage | undefined;
  let crash: Error | undefined;
  await new Promise<void>((resolve) => {
    worker.on("message", (message: DistroWorkerMessage) => {
      if (message.kind === "progress") options.onProgress?.(message.progress);
      else result = message;
    });
    worker.on("error", (err) => (crash = err));
    // --- Only now has the worker let go of its files, which Windows needs before they can be deleted
    worker.on("exit", () => resolve());
  });
  options.signal?.removeEventListener("abort", cancel);
  if (result?.kind === "done") return;
  if (options.signal?.aborted) throw cancelledError();
  if (result?.kind === "failed") throw new NextDistroError(result.error.kind, result.error.message, result.error.detail);
  throw new NextDistroError("failed", crash?.message ?? "The worker stopped without a result.");
}
