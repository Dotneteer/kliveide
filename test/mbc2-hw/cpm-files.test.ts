import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { CpmFileSystem, reservedTracksOfName } from "../../src/common/diskfs/cpmfs";
import { openDiskFileSystem } from "../../src/common/diskfs/open";
import { DiskFsError } from "../../src/common/diskfs/types";
import { createMbc2Session, Mbc2MemoryCard, REPO_ROOT, type Mbc2TestSession } from "../harness/mbc2";

/**
 * Klive's CP/M file system against CP/M itself (`dev/plans/Z80_MBC2_PLAN.md`, milestone e): a file Klive puts on a disk
 * runs in CP/M 2.2, QP/M and CP/M 3, and a file they write is read back. It needs the user's own SD card in
 * `.local/z80-mbc2/sd` (decision D2) and reads it into memory: nothing here writes to that folder.
 */

const CARD = join(REPO_ROOT, ".local/z80-mbc2/sd");
const names = existsSync(CARD) ? readdirSync(CARD) : [];
const file = (name: string) => new Uint8Array(readFileSync(join(CARD, names.find((n) => n.toUpperCase() === name)!)));

const BOOT_FILES = ["CPM22.BIN", "QPMLDR.BIN", "CPMLDR.COM"];
const cardOf = (set: number) =>
  new Mbc2MemoryCard({
    [BOOT_FILES[set]]: file(BOOT_FILES[set]),
    [`DS${set}N00.DSK`]: file(`DS${set}N00.DSK`),
    [`DS${set}N01.DSK`]: file(`DS${set}N01.DSK`)
  });

/** A program of `size` bytes that jumps to its end and prints from there: it runs only when every block is in its place */
function farProgram (text: string, size: number): Uint8Array {
  const code = new Uint8Array(size).fill(0x76);
  const message = [...`${text}\r\n$`].map((c) => c.charCodeAt(0));
  const tail = size - message.length - 9;
  const at = 0x100 + tail;
  const messageAt = at + 9;
  code.set([0xc3, at & 0xff, at >> 8]);
  code.set([0x0e, 0x09, 0x11, messageAt & 0xff, messageAt >> 8, 0xcd, 0x05, 0x00, 0xc9, ...message], tail);
  return code;
}

function say (s: Mbc2TestSession, line: string, wanted: string, maxFrames = 1500): string {
  // --- Then on to the prompt: what is typed before it is lost
  s.clearText().type(`${line}\n`).waitForText(wanted, maxFrames).runFrames(100);
  return s.text();
}

/** Edits a disk of the card, as the File Manager does while the machine is stopped */
function edit (card: Mbc2MemoryCard, disk: string, change: (fs: CpmFileSystem) => void): void {
  const fs = openDiskFileSystem(card.files[disk], disk) as CpmFileSystem;
  change(fs);
  card.files[disk] = fs.image();
}

describe.skipIf(names.length === 0)("CP/M disks: Klive and the board's own systems", () => {
  it("every disk of the card opens as what it is", () => {
    const refused: Record<string, string> = {};
    for (const name of names.filter((n) => /^DS\dN\d\d\.DSK$/i.test(n))) {
      const image = file(name.toUpperCase());
      try {
        // --- Not told the name, so the directory alone decides
        const fs = new CpmFileSystem(image, "");
        expect(fs.reservedTracks, name).toBe(reservedTracksOfName(name));
        for (const f of fs.list()) expect(fs.read(f.name).length, `${name} ${f.name}`).toBe(f.size);
        expect(Buffer.compare(fs.image(), image), name).toBe(0);
      } catch (err) {
        if (!(err instanceof DiskFsError)) throw err;
        refused[name.toUpperCase()] = err.code;
      }
    }
    expect(refused).toEqual({ "DS3N20.DSK": "ucsdDisk", "DS3N21.DSK": "ucsdDisk", "DS4N00.DSK": "collapseOsDisk", "DS5N01.DSK": "fuzixDisk" });
  });

  it.each([
    ["CP/M 2.2", 0, "PIP"],
    ["QP/M", 1, "QPIP"],
    ["CP/M 3", 2, "PIP"]
  ])("%s runs what Klive put on its disks, and Klive reads what it wrote", async (_name, set, copier) => {
    const card = cardOf(set);
    const a = `DS${set}N00.DSK`;
    const b = `DS${set}N01.DSK`;
    const small = farProgram("SMALL RUNS", 300);
    // --- Two directory entries: more than 32K
    const big = farProgram("BIG RUNS", 36000);
    const text = new TextEncoder().encode("Written by Klive\r\n");
    edit(card, a, (fs) => {
      fs.write({ name: "KSMALL.COM", kind: "raw", data: small });
      fs.write({ name: "KNOTE.TXT", kind: "raw", data: text });
    });
    edit(card, b, (fs) => fs.write({ name: "KBIG.COM", kind: "raw", data: big }));

    const s = await createMbc2Session({ clock: 8_000_000, card, bootMode: "os", diskSet: set, rtc: new Date(2026, 11, 22, 10, 30, 0) });
    s.waitForText("A>", 3000).runFrames(100);
    say(s, "KSMALL", "SMALL RUNS");
    say(s, "TYPE KNOTE.TXT", "Written by Klive");
    say(s, "B:", "B>");
    say(s, "KBIG", "BIG RUNS");
    say(s, "A:", "A>");
    say(s, `${copier} KCOPY.COM=B:KBIG.COM`, "A>", 6000);
    say(s, "ERA KNOTE.TXT", "A>");

    const after = openDiskFileSystem(card.files[a], a);
    expect(after.list().some((f) => f.name === "KNOTE.TXT")).toBe(false);
    expect(after.read("KCOPY.COM").subarray(0, big.length)).toEqual(big);
  });

  it("CP/M 2.2's SAVE is copied out", async () => {
    const card = cardOf(0);
    const s = await createMbc2Session({ clock: 8_000_000, card, bootMode: "os", diskSet: 0 });
    s.waitForText("A>", 3000).runFrames(20);
    say(s, "SAVE 2 KSAVED.COM", "A>");
    s.runFrames(20);
    const saved = openDiskFileSystem(card.files["DS0N00.DSK"], "DS0N00.DSK").read("KSAVED.COM");
    expect(saved).toHaveLength(512);
  });

  it("CP/M 3 shows no date for a file Klive added", async () => {
    const card = cardOf(2);
    edit(card, "DS2N00.DSK", (fs) => fs.write({ name: "KNOTE.TXT", kind: "raw", data: new Uint8Array(1) }));
    const s = await createMbc2Session({ clock: 8_000_000, card, bootMode: "os", diskSet: 2 });
    s.waitForText("A>", 3000).runFrames(100);
    const shown = say(s, "DIR KNOTE.TXT [FULL]", "Total", 3000);
    expect(shown).toMatch(/KNOTE +TXT +4k +1 Dir RW +None *\r?\n/);
  });
});
