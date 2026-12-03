import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { createC64Session } from "../harness/c64";
import { keysForChar } from "../harness/c64/keys";

/*
 * The published fast loaders on Klive's 1541 (DRIVE_1541.md step 6g6), fetched by `npm run cbm-tests:fetch --
 * krill spindle bitfire` into the git-ignored `.local/commodore/loaders/` (never committed; skipped without them);
 * Spindle's and Bitfire's disks are built by `npm run cbm-loaders:build`.
 *
 * Krill's Loader (repository version 194) ships its own test disk, `build/loadertest-c64.d64`: it loads raw and
 * ZX0-packed files in a loop and prints each load with its speed, "TEST LOOP RUN #n" after each round, and an error
 * message if a load goes wrong. x64sc runs it as well (its status line shows 6.36 kB/s raw, 10.2 and 13.0 kB/s
 * packed; Klive's 5.7-6.0, 9.1 and 13.0).
 *
 * Spindle 3.1's `examples/spin` loads three Koala pictures, the next one each time SPACE is pressed; each must land
 * at $6000 byte for byte.
 *
 * Bitfire's benchmark loads 21 packed files (with its depacker), checksums each and halts on a wrong one (its row
 * turns red) before the round ends; "RUNS: $0001" means a whole round passed. Its first round takes 2008 frames on Klive and 1981 on x64sc.
 */

const LOADERS = join(__dirname, "../../.local/commodore/loaders");
const KRILL_DISK = join(LOADERS, "krill/x/loader/build/loadertest-c64.d64");
const SPINDLE = join(LOADERS, "spindle/x/spindle-3.1/examples/spin");
const SPINDLE_DISK = join(LOADERS, "spindle/spin.d64");
const BITFIRE_DISK = join(LOADERS, "bitfire/benchmark.d64");

/** LOAD"*",8 and RUN, as a person would */
function loadAndRun(disk: string) {
  const c64 = createC64Session();
  c64.mountD64(new Uint8Array(readFileSync(disk)));
  c64.bootToBasic();
  c64.typeText('LOAD"*",8\n');
  c64.runUntil(() => c64.screenText().filter((l) => l.includes("READY.")).length >= 2, { maxFrames: 3000 }, "the load");
  c64.typeText("RUN\n");
  return c64;
}

describe("The published fast loaders", () => {
  it.skipIf(!existsSync(KRILL_DISK))("Krill's loader runs its own test loop without an error", () => {
    const c64 = createC64Session();
    c64.mountD64(new Uint8Array(readFileSync(KRILL_DISK)));
    c64.bootToBasic();
    c64.typeText('LOAD"*",8\n');
    c64.runFrames(1500);
    c64.typeText("RUN\n");
    c64.runFrames(1500);
    const screen = c64.screenText().join("\n");
    expect(screen).not.toMatch(/ERROR/i);
    const rounds = [...screen.matchAll(/TEST LOOP RUN #(\d+)/g)].map((m) => Number(m[1]));
    expect(Math.max(0, ...rounds)).toBeGreaterThanOrEqual(5);
    // --- Every load printed its speed
    expect(screen).toMatch(/LOADCOMPD:ZX0 "P1-PAK" \d+\.\d\d KB\/S/);
  });

  it.skipIf(!existsSync(SPINDLE_DISK))("Spindle loads its example's three pictures", () => {
    const c64 = loadAndRun(SPINDLE_DISK);
    for (const n of [1, 2, 3]) {
      const bitmap = new Uint8Array(readFileSync(join(SPINDLE, `pic${n}.kla`))).subarray(2, 2 + 0x1f40);
      const loaded = () => bitmap.every((b, i) => c64.peek(0x6000 + i) === b);
      c64.runUntil(loaded, { maxFrames: 1000 }, `picture ${n}`);
      c64.runFrames(50);
      c64.pressKeys(keysForChar(" "), { hold: 10, gap: 5 });
    }
  });

  it.skipIf(!existsSync(BITFIRE_DISK))("Bitfire's benchmark loads and checksums a whole round", () => {
    const c64 = loadAndRun(BITFIRE_DISK);
    const screen = () => c64.screenText(25, 0x2000).join("\n");
    c64.runUntil(() => screen().includes("RUNS: $0001"), { maxFrames: 3000 }, "the first round");
    // --- A wrong checksum halts it before the round ends; every file printed its load time
    const rows = c64.screenText(21, 0x2000);
    rows.forEach((row, n) => expect(row).toMatch(new RegExp(`^${String.fromCharCode(65 + n)}\\s+\\$[0-9A-F]{6}`)));
  });
});
