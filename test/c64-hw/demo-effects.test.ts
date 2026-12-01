import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { assemblePrg, EFFECTS_FOLDER, effectPicture, runPrgToExit } from "../harness/c64/demoEffects";
import { VIC2_CHIPS } from "../harness/c64/session";
import { PEPTO_PAL } from "../harness/c64/viceTestprogs";

/*
 * The demo effects (COMMODORE_PLAN.md Phase 4d; C64.md §4 "Proof"): Klive's own programs in `effects/`, each
 * assembled by Klive's 6502 assembler, autostarted and run to its debug-cartridge exit. Every picture was
 * compared with VICE x64sc 3.9's (the same PRG, `-debugcart -exitscreenshot`, 2026-12-01): identical pixel for
 * pixel on both chips, then checked by eye by the project author, and pinned here as a SHA-1 of the 384 x 272
 * colour indices framed as VICE's PAL screenshots. A changed hash is reviewed against x64sc again before it is
 * re-pinned (`.local/c64-wip/effects/effcmp.ts`). `C64_EFFECTS_PNG=<dir>` writes the pictures.
 */

const PICTURES: Record<string, Record<"6569" | "8565", string>> = {
  "borders-tb": { "6569": "999c1888b4fbbcc4f96855c30a38702f141ff245", "8565": "999c1888b4fbbcc4f96855c30a38702f141ff245" },
  "borders-side": { "6569": "b5369cfa2e5a50a13d370bb20ab526266f3751c1", "8565": "b5369cfa2e5a50a13d370bb20ab526266f3751c1" },
  fld: { "6569": "949f36885f2c738220d86a16d8065d58288f1b2c", "8565": "949f36885f2c738220d86a16d8065d58288f1b2c" },
  linecrunch: { "6569": "a87d68959641dd6daef83ef40bc8e9cee850f6bc", "8565": "a87d68959641dd6daef83ef40bc8e9cee850f6bc" },
  vsp: { "6569": "9021df3c6fe42d3ad76dc9561faecaa85f17ca0b", "8565": "9021df3c6fe42d3ad76dc9561faecaa85f17ca0b" },
  fli: { "6569": "1a6c567b67386901a43e122b8194778660d3e880", "8565": "1a6c567b67386901a43e122b8194778660d3e880" },
  "sprite-stretch": { "6569": "3bf58f0f8e1f997345040c72ad35cc361b08e291", "8565": "3bf58f0f8e1f997345040c72ad35cc361b08e291" },
  "sprite-multiplex": { "6569": "310784ee526ec67e3c8f666f6c622c40601bad26", "8565": "310784ee526ec67e3c8f666f6c622c40601bad26" }
};

/** Writes the picture as a PNG through VICE's PAL pepto palette when `C64_EFFECTS_PNG` names a folder */
async function writePictureIfAsked(name: string, picture: Uint8Array): Promise<void> {
  const dir = process.env.C64_EFFECTS_PNG;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  const rgb = Buffer.alloc(picture.length * 3);
  picture.forEach((index, i) => {
    rgb[i * 3] = PEPTO_PAL[index] >> 16;
    rgb[i * 3 + 1] = (PEPTO_PAL[index] >> 8) & 0xff;
    rgb[i * 3 + 2] = PEPTO_PAL[index] & 0xff;
  });
  await sharp(rgb, { raw: { width: 384, height: 272, channels: 3 } }).png().toFile(join(dir, `${name}.png`));
}

describe("the demo effects (pinned pictures)", () => {
  for (const [effect, hashes] of Object.entries(PICTURES)) {
    for (const chip of ["6569", "8565"] as const) {
      it(`${effect} on the ${chip}`, async () => {
        const { prg } = await assemblePrg(join(EFFECTS_FOLDER, `${effect}.k6502.asm`));
        const picture = effectPicture(runPrgToExit(prg, VIC2_CHIPS[chip]));
        await writePictureIfAsked(`${effect}-${chip}`, picture);
        expect(createHash("sha1").update(picture).digest("hex")).toBe(hashes[chip]);
      });
    }
  }
});
