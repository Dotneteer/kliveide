/*
 * The LZ80N settings (`dev/plans/LZ80N_INTEGRATION_PLAN.md`, decision D1). The compiler is set up through the
 * tool setup dialog; the build option is a project setting `Lz80nCompiler` reads through the settings reader.
 */
export const LZ80N_ALL = "lz80n";
export const LZ80N_INSTALL_FOLDER = "lz80n.root";
export const LZ80N_EXECUTABLE_PATH = "lz80n.executablePath";
/** The version the dialog's test reported when the setup was applied, metadata only. */
export const LZ80N_VERSION = "lz80n.version";
/** Peephole optimisation of the generated assembly (on by default; off passes `-O0`). */
export const LZ80N_OPTIMIZE = "lz80n.optimize";

/** The oldest compiler Klive is tested with. */
export const LZ80N_MIN_VERSION = "2.1.0";
/** The first compiler with `--debug` (source-level debugging) and `--check`. */
export const LZ80N_DEBUG_VERSION = "2.2.0";

/** Whether `version` (`2.10.1`) is older than `minimum`. */
export function isOlderVersion(version: string, minimum: string): boolean {
  const [a, b] = [version, minimum].map((v) => v.split(".").map((part) => parseInt(part, 10)));
  for (let i = 0; i < b.length; i++) {
    if ((a[i] ?? 0) !== b[i]) return (a[i] ?? 0) < b[i];
  }
  return false;
}

/**
 * The error code of "LZ80N is not set up / not working": the build output follows the message with a link that
 * opens the setup dialog (`compile-code.ts`), keyed on this code, never on the message's text.
 */
export const LZ80N_SETUP_ERROR_CODE = "LZ80N-SETUP";
