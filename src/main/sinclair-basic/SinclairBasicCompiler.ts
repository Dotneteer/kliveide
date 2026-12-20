import fs from "fs";
import path from "path";

import type { IKliveCompiler, KliveCompilerOutput } from "@abstractions/CompilerInfo";
import type { AppState } from "@common/state/AppState";
import type { IFileProvider } from "@renderer/core/IFileProvider";
import type { SinclairBasicModel } from "@common/basic/sinclairListing";

import { MI_SPECTRUM_128, MI_SPECTRUM_3E, MI_SPECTRUM_48 } from "@common/machines/constants";
import { createHeadlessMachine } from "@common/headless/HeadlessMachineFactory";
import { artifactNameOf } from "@common/headless/headlessMachines";
import { findWasmArtifact } from "@main/unit-tests/wasmArtifacts";
import { buildSinclairListing } from "./buildSinclairListing";
import { RomSyntaxChecker, type RomCheckMachine } from "./romSyntaxCheck";
import { MC_SP3_ROM_SET } from "@common/machines/constants";
import { getP3Model, getP3RomSet, type P3RomSetId } from "@emu/machines/zxSpectrumP3e/p3RomSets";

/*
 * The Sinclair BASIC listing compiler (dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md D1, D5): `.sbas`
 * files, language `sinclairbas`. Build reads the listing and has the ROM check every line on a
 * headless 48K, 128K or +2A/+3 core (the +3 with the emulated machine's ROM set), booted once per
 * process; the background check does the same, so the editor shows the ROM's own syntax errors. There
 * is no debugging (D7).
 */

export const SINCLAIR_BASIC_LANGUAGE = "sinclairbas";

/** ROMs from the app's public folder */
class PublicRomProvider implements IFileProvider {
  constructor (private readonly publicFolder: string) {}
  async readTextFile (file: string): Promise<string> {
    return fs.readFileSync(this.resolve(file), "utf8");
  }
  async readBinaryFile (file: string): Promise<Uint8Array> {
    return new Uint8Array(fs.readFileSync(this.resolve(file)));
  }
  writeTextFile (): Promise<void> {
    throw new Error("The ROM check does not write files.");
  }
  writeBinaryFile (): Promise<void> {
    throw new Error("The ROM check does not write files.");
  }
  private resolve (file: string): string {
    return path.isAbsolute(file) ? file : path.join(this.publicFolder, file);
  }
}

let sharedChecker: RomSyntaxChecker | undefined;

/** The machine id and configuration the ROM check boots for one of its dialects */
function checkMachineSpec (id: "sp48" | "sp128" | "spp3e", p3RomSet?: P3RomSetId): { machineId: string; config?: Record<string, unknown> } {
  if (id === "spp3e") return { machineId: MI_SPECTRUM_3E, config: { [MC_SP3_ROM_SET]: p3RomSet } };
  return { machineId: id === "sp48" ? MI_SPECTRUM_48 : MI_SPECTRUM_128 };
}

/**
 * Makes the ROM check boot its machines through `create`: the command line finds its cores and ROMs
 * next to itself, not where the app keeps them
 */
export function useSinclairCheckMachines (
  create: (machineId: string, config?: Record<string, unknown>) => Promise<RomCheckMachine>
): void {
  sharedChecker = new RomSyntaxChecker((id, p3RomSet) => {
    const { machineId, config } = checkMachineSpec(id, p3RomSet);
    return create(machineId, config);
  });
}

/** The process's ROM checker: the app's own cores and ROMs */
function productChecker (): RomSyntaxChecker {
  sharedChecker ??= new RomSyntaxChecker(async (id, p3RomSet) => {
    const { machineId, config } = checkMachineSpec(id, p3RomSet);
    const artifactName = artifactNameOf(machineId);
    const artifactPath = findWasmArtifact(artifactName, __dirname, process.resourcesPath);
    if (!artifactPath) throw new Error(`The ${artifactName} machine core was not found next to the app.`);
    const publicFolder = process.env.PUBLIC ?? path.join(__dirname, "../renderer");
    const machine = await createHeadlessMachine({
      machineId,
      config,
      readArtifact: () => new Uint8Array(fs.readFileSync(artifactPath)),
      fileProvider: new PublicRomProvider(publicFolder)
    });
    return machine as unknown as RomCheckMachine;
  });
  return sharedChecker;
}

/** The BASIC a listing without `#!model` is for: the emulated machine's own */
export function defaultSinclairModel (machineId: string | undefined): SinclairBasicModel {
  return machineId === MI_SPECTRUM_128 || machineId === MI_SPECTRUM_3E ? 128 : 48;
}

/**
 * The ROM set whose own ROM checks a listing's 128 BASIC lines: the emulated +2A/+3's (its model's,
 * under its configuration); none on the other machines
 */
export function sinclairCheckRomSet (
  machineId: string | undefined,
  modelId?: string,
  config?: Record<string, unknown>
): P3RomSetId | undefined {
  if (machineId !== MI_SPECTRUM_3E) return undefined;
  return getP3RomSet({ ...(getP3Model(modelId)?.config ?? {}), ...(config ?? {}) }).id;
}

export class SinclairBasicCompiler implements IKliveCompiler {
  private state?: AppState;

  readonly id = "SinclairBasicCompiler";
  readonly language = SINCLAIR_BASIC_LANGUAGE;
  readonly providesKliveOutput = true;

  constructor (private readonly checker: () => RomSyntaxChecker | undefined = productChecker) {}

  setAppState (state: AppState): void {
    this.state = state;
  }

  async compileFile (filename: string): Promise<KliveCompilerOutput> {
    const source = fs.readFileSync(filename, "utf8");
    const emulator = this.state?.emulatorState;
    return buildSinclairListing(source, filename, {
      model: defaultSinclairModel(emulator?.machineId),
      checker: this.checker(),
      p3RomSet: sinclairCheckRomSet(emulator?.machineId, emulator?.modelId, emulator?.config)
    });
  }

  /** A listing is not debugged: no line takes a breakpoint (D7) */
  async lineCanHaveBreakpoint (): Promise<boolean> {
    return false;
  }
}
