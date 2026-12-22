// Records what the current Klive IDE's disk code writes, as reference data for the port
// (.ai/plans/ZX_SPECTRUM_P3_PLAN.md, D1, Q3): the size and the SHA-256 of each corpus disk's file, of
// each blank disk, and of a disk after changes. DskFileTests makes the same files with the port.
//
//   node build/dsk-reference.mjs [path to the current Klive IDE's checkout]
//
// The checkout defaults to ../kliveide. It needs its node_modules: the script bundles the IDE's
// TypeScript with the esbuild there, in memory, and writes nothing to it. The file goes to
// tests/Klive.Emulation.Tests/Media/Reference/.

import { mkdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const checkout = resolve(process.argv[2] ?? join(root, "..", "kliveide"));
const outDir = join(root, "tests/Klive.Emulation.Tests/Media/Reference");

const { buildSync } = createRequire(join(checkout, "package.json"))("esbuild");
const bundle = buildSync({
  stdin: {
    contents: `
      export * from "@emu/machines/disk/disk-changes";
      export * from "@emu/machines/disk/disk-writer";
      export * from "@emu/machines/disk/blank-dsk";
      export * from "./test/disk/dskCorpus";`,
    resolveDir: checkout,
    loader: "ts"
  },
  alias: { "@emu": join(checkout, "src/emu"), "@common": join(checkout, "src/common") },
  bundle: true,
  format: "esm",
  platform: "node",
  write: false
}).outputFiles[0].text;
const klive = await import(`data:text/javascript;base64,${Buffer.from(bundle).toString("base64")}`);

const record = (name, bytes) => ({
  name,
  length: bytes.length,
  sha256: createHash("sha256").update(bytes).digest("hex")
});

/* The changes to a corpus disk: [track index, sector index, length, value] */
const changes = [
  { name: "weak-sectors", sectors: [[4, 2, 512, 0x99], [0, 0, 512, 0x11]] },
  { name: "mixed-sizes", sectors: [[1, 0, 1024, 0x22], [1, 3, 64, 0x33]] },
  { name: "short-sector", sectors: [[3, 4, 512, 0x44]] },
  { name: "cpc-data", sectors: [[3, 8, 512, 0x55]] }
];

const file = {
  core: execFileSync("git", ["-C", checkout, "log", "-1", "--format=%h"], { encoding: "utf8" }).trim(),
  corpus: klive.DSK_CORPUS.map((d) => record(d.name, klive.writeDiskData(d.disk()))),
  blanks: klive.BLANK_DSK_TYPES.map((type) => record(type, klive.createBlankDsk(type))),
  changes: changes.map(({ name, sectors }) => {
    const map = new Map(
      sectors.map(([t, s, length, value]) => [klive.dskSectorKey(t, s), new Uint8Array(length).fill(value)])
    );
    const contents = klive.applySectorChangesToDiskContents(klive.writeDiskData(klive.corpusDisk(name)), map);
    return { ...record(name, contents), sectors };
  })
};
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "dsk.json"), JSON.stringify(file, null, 2) + "\n");
console.log(`${file.corpus.length} corpus disks, ${file.blanks.length} blank disks, ${file.changes.length} changed disks`);
