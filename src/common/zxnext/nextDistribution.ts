/*
 * What the main process and the windows share about the ZX Spectrum Next distribution (System/Next with
 * NextZXOS) that Klive downloads from SpecNext to the user's computer
 * (`dev/plans/NEXT_DISTRIBUTION_PLAN.md`).
 */

/** Why getting the distribution failed; the dialog words each kind its own way */
export type NextDistroErrorKind =
  /** No connection, or it broke */
  | "network"
  /** The server answered with an error; `detail` is the HTTP status */
  | "http"
  /** The files are not the release's: changed, missing or extra ones, or a broken archive */
  | "wrongContents"
  /** The files are another release Klive knows; `detail` is that set's id */
  | "wrongRelease"
  /** `detail` is the number of bytes needed */
  | "noSpace"
  /** The folder cannot be written to */
  | "noPermission"
  /** The folder is inside the app */
  | "insideApp"
  /** A file with the image's name is there, and it is not a good image; `detail` is its path */
  | "foreignFile"
  /** The user's own file is not an archive or an image, or cannot be read */
  | "unreadable"
  /** The distribution is not on this computer */
  | "missing"
  /** Its image is there but cannot be used */
  | "damaged"
  | "cancelled"
  | "failed";

/** What is going on, in the order of the steps */
export type NextDistroStep = "download" | "image" | "check";

/**
 * Progress of a step: bytes for `download` (the total is approximate, and `done` may pass it), files for
 * the others
 */
export type NextDistroProgress = { step: NextDistroStep; done: number; total: number };

/**
 * Where each set's image is: "default" is the default folder (not a path, so a portable Klive can move),
 * anything else the folder the user chose
 */
export type NextDistroLocations = {
  /** The folder offered next time */
  lastFolder?: string;
  sets?: Record<string, string>;
};
