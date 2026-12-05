import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { kernalTap, writeTap } from "../../src/emu/machines/commodore/TapFile";
import { createC64Session } from "../../test/harness/c64";

/*
 * The C64's tapes read back on the oracle (`dev/plans/commodore/C64.md` §7, IDE_INTEGRATION.md step 7m, D-7.16):
 * the TAP export and a tape Klive's Datasette recorded from the KERNAL's own SAVE are played on x64sc with its tape
 * traps off (`+virtualdev1`: its KERNAL reads the pulses), autostarted (LOAD, then RUN). The program is
 * `10 POKE 55295,42`: the debug cartridge's exit, so x64sc ends with code 42 when the tape loaded and ran. Local only:
 * it needs an installed x64sc and is never run in CI (the provenance rule: VICE is run, its code is not read).
 *
 * Usage: npx tsx --tsconfig build/tsconfig.node.json dev/scripts/c64-tape-oracle.ts
 *   X64SC=<path to x64sc> (default `.local/vice-plain/bin/x64sc`); the tapes and logs in `.local/c64-tape-oracle/`.
 */

const ROOT = join(__dirname, "../..");
const OUT = join(ROOT, ".local/c64-tape-oracle");
const X64SC = process.env.X64SC ?? join(ROOT, ".local/vice-plain/bin/x64sc");
const EXIT_CODE = 42;

// --- 10 POKE 55295,42 at $0801
const LINE = [0x0a, 0x00, 0x97, ..."55295,42".split("").map((ch) => ch.charCodeAt(0)), 0x00];
const NEXT = 0x0801 + 2 + LINE.length;
const PRG = Uint8Array.from([0x01, 0x08, NEXT & 0xff, NEXT >> 8, ...LINE, 0x00, 0x00]);

/* The program SAVEd by the KERNAL on Klive's core, recorded by its Datasette */
function recordedTap(): Uint8Array {
  const c64 = createC64Session().bootToBasic();
  c64.typeText("10 POKE55295,42\n");
  c64.runFrames(10);
  c64.recordTape();
  c64.typeText('SAVE"ORACLE"\n');
  c64.runUntil(() => c64.tape.motor, { maxFrames: 300 }, "the motor");
  c64.runUntil(() => c64.isWaitingForKey(), { maxFrames: 4000 }, "READY after the SAVE");
  return writeTap(c64.recording());
}

/* x64sc under `script` (VICE 3.9's logger crashes when its output is not a terminal); its exit code */
function runX64sc(tapFile: string, stem: string): number | null {
  const args = ["-default", "-pal", "+virtualdev1", "-debugcart", "-warp", "-limitcycles", "90000000", "-autostart", tapFile];
  const env = { ...process.env, SDL_VIDEODRIVER: "dummy", SDL_RENDER_DRIVER: "software" };
  const run =
    process.platform === "darwin"
      ? spawnSync("script", ["-q", `${stem}.log`, X64SC, ...args], { env, timeout: 600_000, stdio: "ignore" })
      : spawnSync("script", ["-q", "-c", [X64SC, ...args].join(" "), `${stem}.log`], { env, timeout: 600_000, stdio: "ignore" });
  return run.status;
}

if (!existsSync(X64SC)) {
  console.error(`No x64sc at ${X64SC}: set X64SC to an installed VICE 3.9 x64sc.`);
  process.exit(2);
}
mkdirSync(OUT, { recursive: true });
let failed = 0;
for (const [name, tap] of [
  ["export", kernalTap(PRG, "ORACLE")],
  ["recorded", recordedTap()]
] as const) {
  const file = join(OUT, `${name}.tap`);
  writeFileSync(file, tap);
  const code = runX64sc(file, join(OUT, name));
  const ok = code === EXIT_CODE;
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}.tap on x64sc: exit ${code} (${ok ? "loaded and ran" : `expected ${EXIT_CODE}`})`);
}
process.exit(failed ? 1 : 0);
