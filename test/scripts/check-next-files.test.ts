import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { NEXT_ROM_SETS } from "@common/zxnext/romSets";
import { readNextRom } from "../harness/zxnext/core/roms";

/*
 * No file of the ZX Spectrum Next's system software may come back into the repository or into the app
 * (`dev/scripts/check-next-files.cjs`). The release build runs the same check on the packaged app.
 */
const ROOT = path.join(__dirname, "../..");
const check = createRequire(__filename)(path.join(ROOT, "dev/scripts/check-next-files.cjs"));

describe("the ZX Spectrum Next's system software", () => {
  let dir: string;
  beforeEach(() => (dir = fs.mkdtempSync(path.join(os.tmpdir(), "klive-next-files-"))));
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));
  const put = (file: string, data: string | Uint8Array) => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), data);
  };

  it("has no file in the repository", () => {
    expect(check.trackedProblems()).toEqual([]);
  });

  it("is not packaged: no resource folder names an SD card", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
    const entries = pkg.build.extraResources as Array<{ from: string; to: string }>;
    expect(entries.filter(({ from, to }) => /next-(sd|distro)/.test(`${from} ${to}`))).toEqual([]);
  });

  it("is found by a ROM's or a card's name, in any folder", () => {
    for (const name of new Set(Object.values(NEXT_ROM_SETS).flatMap((set) => Object.keys(set.files)))) put(`roms/${name}`, "x");
    put("next-sd/nextzxos-26.11.cim.gz", "x");
    put("card.CIM", "x");
    put("roms/bootrom_ab.bin", "x");
    expect(check.folderProblems(dir)).toHaveLength(8);
  });

  it("is found by a ROM's bytes under another name", () => {
    put("misc/data.bin", readNextRom("enNxtmmc.rom"));
    expect(check.folderProblems(dir)).toEqual([expect.stringMatching(/data\.bin: the bytes of enNxtmmc\.rom/)]);
  });

  it("is found inside an .asar archive", async () => {
    put("app/out/enNextZX.rom", "x");
    const asar = createRequire(__filename)("@electron/asar");
    await asar.createPackage(path.join(dir, "app"), path.join(dir, "packed", "app.asar"));
    expect(check.folderProblems(path.join(dir, "packed"))).toEqual([expect.stringContaining("enNextZX.rom")]);
  });

  it("leaves Klive's own annotations and other files alone", () => {
    put("roms/zxnext/nextzxos-2.08/enNextZX.rom.dis", "{}");
    put("roms/other.rom", new Uint8Array(8192));
    expect(check.folderProblems(dir)).toEqual([]);
  });
});
