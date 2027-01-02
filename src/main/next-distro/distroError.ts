import type { NextDistroErrorKind } from "@common/zxnext/nextDistribution";

/** A failure the dialog can word; the message is the technical detail (English) */
export class NextDistroError extends Error {
  constructor(
    readonly kind: NextDistroErrorKind,
    message: string,
    readonly detail?: number | string
  ) {
    super(message);
    this.name = "NextDistroError";
  }
}

export function cancelledError(): NextDistroError {
  return new NextDistroError("cancelled", "Cancelled.");
}

/** Any error as a `NextDistroError`: disk-full and permission errors by their code, others as `fallback` */
export function toDistroError(err: unknown, fallback: NextDistroErrorKind): NextDistroError {
  if (err instanceof NextDistroError) return err;
  const message = err instanceof Error ? err.message : String(err);
  const { code, name } = (err ?? {}) as { code?: string; name?: string };
  if (name === "AbortError" || name === "DownloadCancelledError") return cancelledError();
  if (code === "ENOSPC" || code === "EDQUOT") return new NextDistroError("noSpace", message);
  if (code === "EACCES" || code === "EPERM" || code === "EROFS") return new NextDistroError("noPermission", message);
  return new NextDistroError(fallback, message);
}
