/*
 * The machine a session starts on, and who must wait for it. The IDE reopens its last project as soon as its
 * window is ready, while the emulator may still be setting up the saved machine: a ZX Spectrum Next may even
 * ask for a download and wait for the user. A project opened meanwhile would find no machine.
 */

let settled: Promise<void> = Promise.resolve();

/**
 * The session's machine is about to be set up: until the returned function is called, `startupMachineSettled`
 * waits. Call it also when the setup fails.
 */
export function beginStartupMachine(): () => void {
  let done!: () => void;
  settled = new Promise((resolve) => (done = resolve));
  return done;
}

/** Resolves once the session has the machine it starts on; at once when no startup is under way */
export function startupMachineSettled(): Promise<void> {
  return settled;
}
