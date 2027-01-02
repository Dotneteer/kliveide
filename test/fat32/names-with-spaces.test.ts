import { afterEach, beforeEach, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { FatFileSystem } from "@common/diskfs/fat";
import { CimFileManager } from "@main/fat32/CimFileManager";
import { Fat32Volume } from "@main/fat32/Fat32Volume";
import { O_RDONLY } from "@main/fat32/Fat32Types";
import { withHardDisk } from "@main/hard-disk-images";

/*
 * A name that is 8.3 but for its spaces was stored without them ("BIOS API.txt" became "BIOSAPI.txt"),
 * and a lower-case 8.3 name was listed in upper case.
 */
let dir: string;
beforeEach(() => (dir = fs.mkdtempSync(path.join(os.tmpdir(), "klive-fat-names-"))));
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

it("keeps the spaces and the case of names", () => {
  const file = path.join(dir, "card.cim");
  const cim = new CimFileManager().createFile(file, 64);
  const volume = new Fat32Volume(cim);
  volume.format("TEST");
  volume.init();
  volume.mkdir("My Docs");
  const names = ["BIOS API.txt", "lg18info .txt", "readme.txt", "README.1ST", "Mixed.Txt", "My Docs/a b.c"];
  // --- Twice, as `ncp` copies over a file: the second finds the first and removes it
  for (const name of [...names, ...names]) {
    volume.remove(name);
    const created = volume.createFile(name)!;
    created.writeFileData(new Uint8Array([name.length]));
    created.close();
  }
  for (const name of names) expect(volume.open(name, O_RDONLY), name).not.toBeNull();
  cim.close();
  withHardDisk(file, (device) => {
    const fat = FatFileSystem.open(device);
    const listed = [...fat.list(), ...fat.list({ dir: "My Docs" })].map((e) => e.name);
    expect(listed.sort()).toEqual([...names, "My Docs"].sort());
  });
});
