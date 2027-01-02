import fs from "fs";
import os from "os";
import path from "path";

import type { IFileProvider } from "@renderer/core/IFileProvider";
import { createHeadlessMachine, type HeadlessMachine } from "@common/headless/HeadlessMachineFactory";
import { artifactNameOf, headlessUnsupportedMessage } from "@common/headless/headlessMachines";
import { SETTING_NEXT_DISTRO_LOCATIONS } from "@common/settings/setting-const";
import type { NextDistroLocations } from "@common/zxnext/nextDistribution";
import { NEXT_ROM_SETS, type NextRomSetId } from "@common/zxnext/romSets";
import { defaultFolderIn, imageByLocations, imageName, readPublicNextRom } from "@main/next-distro/distributionRoms";
import { NextDistroError } from "@main/next-distro/distroError";
import { KLIVE_HOME_FOLDER } from "@main/settings";
import { resolveSettingsFilePath } from "@main/settings-path";
import { findWasmArtifact } from "@main/unit-tests/wasmArtifacts";
import { CliError, EXIT_INTERNAL, usageError } from "./exit-codes";

/*
 * The machine a headless verb runs (`dev/plans/UNIT_TESTS_CLI_PLAN.md` D6, T3): G5.5's factory, the
 * core's bytes read from a real file path and the ROMs from the app's public folder, with
 * `--rom <name>=<file>` and the project's `unitTests.roms` taking a ROM's place. The ZX
 * Spectrum Next's ROMs come from the distribution the IDE downloaded, or from `--next-distro`'s folder:
 * where it is, is the only thing read from the IDE's settings. The command line downloads nothing.
 */

/**
 * Where a ZX Spectrum Next distribution's image is: in `--next-distro`'s folder, else where the IDE put it
 */
export function nextImageLocator(
  folder: string | undefined,
  env: NodeJS.ProcessEnv,
  home = os.homedir()
): (setId: NextRomSetId) => string {
  if (folder) return (setId) => path.join(folder, imageName(setId));
  let locations: NextDistroLocations | undefined;
  try {
    const { userSettings } = JSON.parse(fs.readFileSync(resolveSettingsFilePath(home, env), "utf8"));
    locations = SETTING_NEXT_DISTRO_LOCATIONS.split(".").reduce((value, key) => value?.[key], userSettings);
  } catch {
    // --- No settings yet: the default folder
  }
  return (setId) => imageByLocations(setId, locations, defaultFolderIn(path.join(home, KLIVE_HOME_FOLDER)));
}

/**
 * `--next-distro <folder>` as an absolute path
 * @throws CliError (exit code 3) when it is not a folder
 */
export function nextDistroFolder(option: string | undefined, cwd: string): string | undefined {
  if (option === undefined) return undefined;
  const folder = path.resolve(cwd, option);
  if (!fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) {
    throw usageError(`--next-distro takes the folder with the ZX Spectrum Next distribution's .cim images: ${folder} is not a folder.`);
  }
  return folder;
}

/** What to do about a distribution that is not there, or is damaged */
function nextDistroMessage(err: NextDistroError): string {
  const images = Object.entries(NEXT_ROM_SETS).map(([id, set]) => `${id}.cim (NextZXOS ${set.nextZxOs})`);
  return (
    `${err.message}\nSelect this ZX Spectrum Next model in Klive IDE to download it, or name the folder that has it ` +
    `with --next-distro <folder>. The images are ${images.join(", ")}.`
  );
}

/** The ROMs Klive ships, and the overrides by ROM name (`sp48` stands for `roms/sp48.rom`) */
export class CliRomProvider implements IFileProvider {
  constructor(
    private readonly publicFolder: string,
    private readonly overrides: Record<string, string> = {},
    private readonly nextImageOf?: (setId: NextRomSetId) => string
  ) {}
  async readTextFile(file: string): Promise<string> {
    return fs.readFileSync(this.resolve(file), "utf8");
  }
  async readBinaryFile(file: string): Promise<Uint8Array> {
    const full = this.resolve(file);
    // --- A ROM given with --rom wins over the distribution's
    const nextRom =
      this.nextImageOf && full === path.join(this.publicFolder, file) ? readPublicNextRom(file, this.nextImageOf) : undefined;
    return nextRom ?? new Uint8Array(fs.readFileSync(full));
  }
  writeTextFile(): Promise<void> {
    throw new Error("The command line does not write machine files.");
  }
  writeBinaryFile(): Promise<void> {
    throw new Error("The command line does not write machine files.");
  }
  resolve(file: string): string {
    const m = file.replace(/\\/g, "/").match(/^roms\/(.+)\.rom$/);
    if (m && this.overrides[m[1]]) return this.overrides[m[1]];
    return path.isAbsolute(file) ? file : path.join(this.publicFolder, file);
  }
}

/**
 * A packaged app's resources folder, when the bundle runs from one: the bundle is
 * `<resources>/app.asar/out/main/cli.js` (or `app/` without an asar), and the folder holds the ROMs
 * and the cores' `wasm/` copies outside the asar (package.json `extraResources`)
 */
export function findResourcesFolder(baseDir: string): string | undefined {
  const candidate = path.resolve(baseDir, "../../..");
  return fs.existsSync(path.join(candidate, "roms")) && fs.existsSync(path.join(candidate, "wasm")) ? candidate : undefined;
}

/**
 * The app's public folder (ROMs and firmware): `PUBLIC`, a packaged app's resources folder, the
 * renderer's output next to the bundle, or the repository's `src/public` above it.
 *
 * `PUBLIC` counts only when it holds a `roms` folder, like every other candidate: Windows sets
 * `PUBLIC` for every process (`C:\Users\Public`), and taking that folder made the packaged command
 * line look for its ROMs there.
 */
export function findPublicFolder(baseDir: string, env: NodeJS.ProcessEnv): string | undefined {
  if (env.PUBLIC && fs.existsSync(path.join(env.PUBLIC, "roms"))) return env.PUBLIC;
  const resources = findResourcesFolder(baseDir);
  if (resources) return resources;
  const beside = path.join(baseDir, "../renderer");
  if (fs.existsSync(path.join(beside, "roms"))) return beside;
  let dir = baseDir;
  for (let i = 0; i < 6; i++) {
    const candidate = path.join(dir, "src/public");
    if (fs.existsSync(path.join(candidate, "roms"))) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return undefined;
}

/**
 * `--rom <name>=<file>` and the project's ROMs, as absolute paths that exist
 * @throws CliError (exit code 3) for a malformed option or a missing file
 */
export function romOverrides(
  options: string[] | undefined,
  projectRoms: Record<string, string>,
  projectFolder: string,
  cwd: string
): Record<string, string> {
  const result: Record<string, string> = {};
  const add = (name: string, file: string, base: string, where: string) => {
    const full = path.resolve(base, file);
    if (!fs.existsSync(full)) throw usageError(`The ROM file ${full} (${where}) does not exist.`);
    result[name] = full;
  };
  for (const [name, file] of Object.entries(projectRoms)) add(name, file, projectFolder, `unitTests.roms.${name}`);
  for (const option of options ?? []) {
    const eq = option.indexOf("=");
    if (eq <= 0 || eq === option.length - 1) {
      throw usageError(`--rom takes <name>=<file>, where <name> is the ROM it replaces (sp48, sp128-0, ...): '${option}'.`);
    }
    add(option.slice(0, eq).trim(), option.slice(eq + 1).trim(), cwd, "--rom");
  }
  return result;
}

export type CliMachineSpec = {
  machineId: string;
  modelId?: string;
  config?: Record<string, any>;
  romOverrides: Record<string, string>;
  /** `--next-distro`: the folder with the ZX Spectrum Next distributions' images */
  nextDistro?: string;
  /** Where the bundle runs from: the core and the ROMs are found from here */
  baseDir: string;
  env: NodeJS.ProcessEnv;
};

/**
 * Creates the machine
 * @throws CliError: exit code 3 for an unsupported machine or a missing Next distribution, 4 for a missing core or ROM folder
 */
export async function createCliMachine(spec: CliMachineSpec): Promise<HeadlessMachine> {
  const unsupported = headlessUnsupportedMessage(spec.machineId);
  if (unsupported) throw usageError(unsupported);
  const artifactName = artifactNameOf(spec.machineId);
  const artifactPath = spec.env.KLIVE_CLI_WASM_DIR
    ? path.join(spec.env.KLIVE_CLI_WASM_DIR, artifactName)
    : findWasmArtifact(artifactName, spec.baseDir, findResourcesFolder(spec.baseDir));
  if (!artifactPath || !fs.existsSync(artifactPath)) {
    throw new CliError(`The ${artifactName} machine core was not found next to the command line.`, EXIT_INTERNAL);
  }
  const publicFolder = findPublicFolder(spec.baseDir, spec.env);
  if (!publicFolder) throw new CliError("Klive's ROM folder was not found next to the command line.", EXIT_INTERNAL);
  try {
    return await createHeadlessMachine({
      machineId: spec.machineId,
      modelId: spec.modelId,
      config: spec.config,
      readArtifact: () => new Uint8Array(fs.readFileSync(artifactPath)),
      fileProvider: new CliRomProvider(publicFolder, spec.romOverrides, nextImageLocator(spec.nextDistro, spec.env))
    });
  } catch (err) {
    if (err instanceof NextDistroError) throw usageError(nextDistroMessage(err));
    throw new CliError(`The machine could not be created: ${err instanceof Error ? err.message : String(err)}`, EXIT_INTERNAL);
  }
}
