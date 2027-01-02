/** Everything a user can do in the ZX Spectrum Next system software dialog */
export type NextDistroIntent =
  // --- Download, and Try again after a failure
  | { type: "downloadRequested" }
  // --- Use a copy the user downloaded
  | { type: "copyRequested" }
  | { type: "browseRequested" }
  | { type: "defaultFolderRequested" }
  | { type: "licenseRequested" }
  | { type: "copyUrlRequested" }
  // --- Cancel, the X and Escape: stops the work
  | { type: "closeRequested" };
