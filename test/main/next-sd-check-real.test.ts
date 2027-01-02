import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { NEXT_ROM_SETS } from "@common/zxnext/romSets";
import { NEXT_PROFILE_IDS, nextProfileOf } from "@emu/machines/zxNext/nextProfiles";
import { checkNextSdCard } from "@main/next-sd/checkNextSdCard";
import { copySdCard, nextSdBaseImage } from "../harness/zxnext/core/sdCards";

/*
 * The SD card check on the distributions' base images: every model's own
 * card passes, a card of another release is named as such, and a working copy of the default
 * card passes too. No core runs, so this stays in the unit tier.
 */

const cardOf = (setId: keyof typeof NEXT_ROM_SETS) => nextSdBaseImage(setId);

describe("checking the real base cards", () => {
  it.each(NEXT_PROFILE_IDS)("passes %s's own card", (modelId) => {
    const card = cardOf(nextProfileOf(modelId).romSet);
    expect(fs.existsSync(card)).toBe(true);
    expect(checkNextSdCard(card, modelId)).toEqual({ status: "ok", file: card });
  });

  it("names the 2.08 card as another release for a 2.10 model", () => {
    const card = cardOf("nextzxos-2.08");
    expect(checkNextSdCard(card, "ks2-30204")).toEqual({
      status: "wrongRelease",
      file: card,
      expected: "nextzxos-2.10",
      found: "nextzxos-2.08"
    });
  });

  it("passes a copy of the default card that can be written to", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "klive-next-sd-real-"));
    try {
      const copy = path.join(dir, "ks3.cim");
      copySdCard(cardOf("nextzxos-26.11"), copy);
      expect(checkNextSdCard(copy, "ks3-30303").status).toBe("ok");
      fs.accessSync(copy, fs.constants.W_OK);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
