import { writeSinclairListing, type WrittenListing } from "@common/basic/sinclairListingWriter";
import { BASIC_SYSVARS } from "@common/basic/basicProgramImage";
import type { SinclairBasicModel } from "@common/basic/sinclairListing";

/*
 * Saving the BASIC Listing panel's program as a Sinclair BASIC listing
 * (dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md, D8): what is read from the machine, which dialect it is,
 * and the file name proposed in the project. The command (`expbas`) does the I/O.
 */

/** The machines whose BASIC the listing format covers */
export const BASIC_LISTING_MACHINES = ["sp48", "sp128", "spp3e"];

/** FLAGS ($5C3B) bit 4: the 128K editor sets it in 128 BASIC; 48 BASIC leaves it clear */
const FLAGS = 0x5c3b;
const FLAGS_128K_MODE = 0x10;

/** The program in memory, between PROG and VARS, and the dialect it was entered in */
export function programInMemory (
  memory: Uint8Array,
  machineId: string
): { bytes: Uint8Array; model: SinclairBasicModel } {
  const word = (address: number) => memory[address] | (memory[address + 1] << 8);
  const prog = word(BASIC_SYSVARS.PROG);
  const vars = word(BASIC_SYSVARS.VARS);
  const bytes = vars > prog ? memory.slice(prog, vars) : new Uint8Array(0);
  const model: SinclairBasicModel = machineId !== "sp48" && memory[FLAGS] & FLAGS_128K_MODE ? 128 : 48;
  return { bytes, model };
}

/** The listing of the program in memory, with a header comment */
export function listingOfMemory (memory: Uint8Array, machineId: string, headerComment: string[]): WrittenListing {
  const { bytes, model } = programInMemory(memory, machineId);
  return writeSinclairListing(bytes, { model, headerComment });
}

/** `.bas` when the project maps it to Sinclair BASIC (its `languages` setting), else `.sbas` */
export function listingExtension (languages: unknown): string {
  if (languages && typeof languages === "object" && !Array.isArray(languages)) {
    const value = (languages as Record<string, unknown>).sinclairbas;
    if (typeof value === "string" && value.split("|").some((e) => e.trim().toLowerCase() === ".bas")) return ".bas";
  }
  return ".sbas";
}

/** `program.sbas`, then `program-2.sbas`, ...: the first name not among `existing` (case ignored) */
export function freeListingName (existing: string[], extension: string, stem = "program"): string {
  const taken = new Set(existing.map((n) => n.toLowerCase()));
  for (let i = 1; ; i++) {
    const name = `${stem}${i === 1 ? "" : `-${i}`}${extension}`;
    if (!taken.has(name.toLowerCase())) return name;
  }
}

/**
 * Whether a file is a Sinclair BASIC listing: `.sbas`, or an extension the project's `languages`
 * setting maps to `sinclairbas` (the same rule as `getFileTypeEntry`, without loading the editor's
 * registries)
 */
export function isSinclairBasicFile (file: string, languages: unknown): boolean {
  const name = file.replace(/^.*[\\/]/, "");
  const extension = name.includes(".") ? name.slice(name.indexOf(".")) : "";
  if (languages && typeof languages === "object" && !Array.isArray(languages)) {
    for (const [language, value] of Object.entries(languages as Record<string, unknown>)) {
      if (typeof value === "string" && value.split("|").some((e) => e.trim() === extension)) {
        return language === "sinclairbas";
      }
    }
  }
  return name.toLowerCase().endsWith(".sbas");
}
