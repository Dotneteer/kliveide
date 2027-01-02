/*
 * What the main process and the windows share about the ZX Spectrum Next distribution (System/Next with
 * NextZXOS) that Klive downloads from SpecNext to the user's computer
 * (`dev/plans/NEXT_DISTRIBUTION_PLAN.md`).
 */

import type { NextRomSetId } from "./romSets";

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
export type NextDistroStep = "download" | "image" | "check" | "card";

/**
 * Progress of a step: bytes for `download` (the total is approximate, and `done` may pass it) and `card`,
 * files for the others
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

/** A failure, as it reaches the dialog; `message` is the technical detail (English) */
export type NextDistroFailure = { kind: NextDistroErrorKind; message: string; detail?: number | string };

/** What the download dialog (`NEXT_DISTRO_DIALOG`) is opened with */
export type NextDistroDialogData = {
  /** The model that needs the distribution, and its display name */
  modelId: string;
  modelName: string;
  /** One download makes every model of the set ready */
  setId: NextRomSetId;
  /** The release's NextZXOS version ("2.10a") */
  nextZxOs: string;
  /** Bytes: the download (approximate), and the most disk space the work takes */
  downloadSize: number;
  spaceNeeded: number;
  /** The folder offered, and the one "Use default" goes back to */
  folder: string;
  defaultFolder: string;
  /** Where the release is, for a user who downloads it in a browser */
  url: string;
  /** The image that is there but cannot be used */
  damagedImage?: string;
};

/** "ready": the distribution is on this computer now; "declined": the user closed the dialog without it */
export type NextDistroDialogResult = "ready" | "declined";

/** The work the main process does for the dialog, which polls this */
export type NextDistroStatus =
  | { state: "idle" }
  | { state: "running"; progress?: NextDistroProgress }
  | { state: "done" }
  | { state: "failed"; error: NextDistroFailure }
  | { state: "cancelled" };
