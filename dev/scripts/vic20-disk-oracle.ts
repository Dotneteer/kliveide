import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { DISK_CASES, diskBefore, diskHashes, type DiskCase, type DiskHashes, XVIC_DISKS } from "../../test/harness/vic20/vicDisk";
import { connectMonitor, EXIT, KEYBOARD_FEED, MEMORY_GET, sleep, startXvic, XVIC } from "./vic20-oracle-monitor";
import { ORACLE_OUT } from "./vic20-picture-oracle";

/*
 * What the VIC-20 writes to a disk, on the oracle (`dev/plans/commodore/VIC20.md` step 9h): types each case's commands into xvic
 * 3.9 with its true 1541, from the same D64 as Klive, and hashes the tracks of the D64 xvic wrote into
 * `test/vic20-hw/xvic-references/disks.json`, which `test/vic20-hw/drive8.test.ts` compares Klive with. Local only (VICE is run,
 * its code is not read). The written disks stay in `.local/vic20-oracle/`.
 *
 * Usage: npx tsx --tsconfig build/tsconfig.node.json dev/scripts/vic20-disk-oracle.ts
 *   COMPARE=1 leaves disks.json alone.
 */

/** The byte each command's marker goes to: the tape buffer, which nothing here uses */
const MARKER = 0x033c;

async function xvicDisk(c: DiskCase): Promise<DiskHashes> {
  const file = join(ORACLE_OUT, `${c.name}.d64`);
  writeFileSync(file, diskBefore());
  const xvic = startXvic(["-default", `-${c.chip}`, "-memory", "none", "-sounddev", "dummy", "-warp", "-drive8type", "1541", "-8", file], `disk-${c.name}`);
  try {
    const monitor = await connectMonitor();
    await monitor.send(EXIT);
    await sleep(1500); // --- READY
    // --- xvic writes a track back when the head leaves it: the last command reads a file, off the directory's track
    for (const [n, command] of [...c.commands, 'LOAD"*",8'].entries()) {
      const text = Buffer.from(`${command}\rPOKE${MARKER},${n + 1}\r`, "latin1");
      await monitor.send(KEYBOARD_FEED, [text.length, ...text]);
      await monitor.send(EXIT);
      for (let i = 0; ; i++) {
        if (i > 600) throw new Error(`${c.name}: ${command} did not end`);
        await sleep(100);
        const answer = await monitor.send(MEMORY_GET, [0, MARKER & 0xff, MARKER >> 8, MARKER & 0xff, MARKER >> 8, 0, 0, 0]);
        await monitor.send(EXIT);
        if (answer[2] === n + 1) break;
      }
    }
    await sleep(2000); // --- The motor stops
    await monitor.quit();
    await sleep(1000);
  } finally {
    xvic.kill();
  }
  return diskHashes(new Uint8Array(readFileSync(file)));
}

async function main(): Promise<void> {
  if (!existsSync(XVIC)) throw new Error(`No xvic at ${XVIC}: set XVIC to an installed VICE 3.9 xvic.`);
  mkdirSync(ORACLE_OUT, { recursive: true });
  const all: Record<string, DiskHashes> = {};
  for (const c of DISK_CASES) {
    all[c.name] = await xvicDisk(c);
    console.log(c.name, "written");
  }
  if (process.env.COMPARE) return;
  writeFileSync(XVIC_DISKS, `${JSON.stringify(all, undefined, 1)}\n`);
}

void main();
