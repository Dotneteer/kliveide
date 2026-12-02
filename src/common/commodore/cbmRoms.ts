import * as manifestModule from "./cbmRomSets.json";

// --- Vite and vitest give a JSON module a default export; a plain CommonJS transpile gives the object itself
const manifest: typeof manifestModule = (manifestModule as any).default ?? manifestModule;

/*
 * The Commodore ROMs Klive ships (`dev/plans/commodore/COMMODORE_PLAN.md` §0.2, decision D2).
 *
 * Each image is committed, unmodified, in `src/public/roms/commodore/`; `cbmRomSets.json` records its
 * part number and what its bytes must be (`npm run cbm-roms:check`, `test/machines/cbm-rom-sets.test.ts`).
 * The rights notice is `src/public/roms/commodore/cbm-roms-readme.txt`. This module is the one place that
 * knows where they are.
 *
 * Neutral: read by the emulator, the main process, the IDE and the tests.
 */

/** A ROM's id, as the manifest names it */
export type CbmRomId = Exclude<keyof typeof manifestModule, "default">;

/** What a ROM is for in its machine */
/** (`dos`: a disk drive's DOS, run by the drive's own 6502) */
export type CbmRomRole = "basic" | "kernal" | "chargen" | "dos";

/** One shipped Commodore ROM image */
export type CbmRomInfo = {
  id: CbmRomId;
  /** The file name under `src/public/roms/commodore/` */
  file: string;
  /** Commodore's part number */
  part: string;
  role: CbmRomRole;
  title: string;
  size: number;
  /** CRC-32 as 8 lowercase hex digits */
  crc32: string;
  /** SHA-1 as 40 lowercase hex digits */
  sha1: string;
  /** The machine IDs that use it */
  machines: string[];
};

/** Every Commodore ROM Klive ships, by id */
export const CBM_ROMS: Readonly<Record<CbmRomId, CbmRomInfo>> = Object.fromEntries(
  (Object.keys(manifest).filter((key) => key !== "default") as CbmRomId[]).map((id) => [
    id,
    { id, ...(manifest[id] as Omit<CbmRomInfo, "id">) }
  ])
) as Record<CbmRomId, CbmRomInfo>;

/** The folder of the Commodore ROMs, relative to `src/public` (as the app's file provider reads it) */
export const CBM_ROM_FOLDER = "roms/commodore";

/** A ROM's file, relative to `src/public` */
export function cbmRomPath(id: CbmRomId): string {
  return `${CBM_ROM_FOLDER}/${CBM_ROMS[id].file}`;
}

/** The CRC-32 of a byte array, as the manifest records it */
export function cbmRomCrc32(bytes: Uint8Array): string {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, "0");
}
