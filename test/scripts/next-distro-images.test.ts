import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { NEXT_ROM_SETS } from "@common/zxnext/romSets";
import { NEW_PROJECT_NEXT_PROFILE_ID, nextProfileOf } from "@emu/machines/zxNext/nextProfiles";
import { nextSdBaseImage } from "../harness/zxnext/core/sdCards";
import { readNextRom } from "../harness/zxnext/core/roms";

/*
 * What the developer's tools take from the fetched ZX Spectrum Next distributions
 * (`dev/scripts/next-distro/images.cjs`).
 */
const images = createRequire(__filename)(path.join(__dirname, "../../dev/scripts/next-distro/images.cjs"));

describe("the distributions for the developer's tools", () => {
  const profile = nextProfileOf(NEW_PROJECT_NEXT_PROFILE_ID);

  it("name the default Next model of nextProfiles.ts, with its working copy and ROM set", () => {
    expect(images.defaultNextModel()).toEqual({ id: profile.id, workingCopy: profile.sdWorkingCopy, romSet: profile.romSet });
    expect(images.defaultNextCard()).toBe(nextSdBaseImage(profile.romSet));
    expect(images.defaultNextCard("/no/such/card.cim")).toBeUndefined();
  });

  it("make a card that can be written to, over an old one too", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "klive-next-images-"));
    try {
      const source = path.join(dir, "base.cim");
      fs.writeFileSync(source, "image");
      fs.chmodSync(source, 0o444);
      const card = path.join(dir, "Klive/ks3.cim");
      for (let i = 0; i < 2; i++) images.copyNextCard(source, card);
      fs.appendFileSync(card, "!");
      expect(fs.readFileSync(card, "utf8")).toBe("image!");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("give a Next ROM from its image, and another ROM from its file", () => {
    const [setId] = Object.keys(NEXT_ROM_SETS) as [keyof typeof NEXT_ROM_SETS];
    expect(images.readRom(`zxnext/${setId}/enNextZX.rom`)).toEqual(readNextRom("enNextZX.rom", setId));
    expect(images.readRom("sp48.rom")).toHaveLength(0x4000);
  });
});
