/*
 * Benchmarks the VIC-20 WASM core (`src/emu/machines/commodore/vic20/wasm/README.md`): milliseconds per PAL frame and
 * the multiple of real time at BASIC's READY prompt, with drive 8 on the serial bus (its DOS idle, no disk) and without
 * it. Three runs, the best kept.
 *
 * M2's gate is M1's (COMMODORE_PLAN.md §4.1): 10x real time with sound and the drive. There is no sound before step 9f
 * (VIC20.md), so until then the figure flatters the core; `--gate` fails below the gate.
 *
 * Usage: npm run benchmark:vic20-wasm [-- --gate]   (builds the artifact first)
 */
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { buildVic20Wasm, output } = require("./build-vic20-wasm.cjs");
const { REPO_ROOT } = require("./repo-root.cjs");

const ROMS = join(REPO_ROOT, "src/public/roms/commodore");
const FRAMES = 1000;
const RUNS = 3;
const GATE = 10;
/** A PAL frame: 312 lines of 71 cycles at 1 108 404.7 Hz */
const FRAME_MS = ((312 * 71) / (4_433_618.75 / 4)) * 1000;
/** The 6561's chip id for `vic20Init` (`vic6561.c`) */
const CHIP_6561 = 1;

async function machine(drive) {
  const { instance } = await WebAssembly.instantiate(readFileSync(output));
  const x = instance.exports;
  const put = (ptr, name) => new Uint8Array(x.memory.buffer).set(readFileSync(join(ROMS, name)), ptr);
  put(x.vic20BasicPtr(), "vic20-basic-901486-01.rom");
  put(x.vic20KernalPtr(), "vic20-kernal-901486-07.rom");
  put(x.vic20ChargenPtr(), "vic20-chargen-901460-03.rom");
  put(x.vic20DriveRomPtr(), "1541-dos-325302-01-901229-05.rom");
  x.vic20Init(CHIP_6561, 0);
  x.vic20SetDrive8(drive ? 1 : 0);
  const frames = (n) => {
    for (let i = 0; i < n; i++) x.vic20ExecuteFrame();
  };
  frames(150); // --- READY
  return frames;
}

function measure(frames) {
  let best = Infinity;
  for (let run = 0; run < RUNS; run++) {
    const start = performance.now();
    frames(FRAMES);
    best = Math.min(best, (performance.now() - start) / FRAMES);
  }
  return best;
}

(async () => {
  buildVic20Wasm();
  let gated = Infinity;
  for (const drive of [false, true]) {
    const ms = measure(await machine(drive));
    const times = FRAME_MS / ms;
    if (drive) gated = times;
    console.log(`READY prompt, ${(drive ? "drive 8" : "no drive").padEnd(10)} ${ms.toFixed(3)} ms/frame  ${times.toFixed(1)}x real time`);
  }
  console.log(`M2's gate: ${gated.toFixed(1)}x with drive 8, no sound yet (${GATE}x needed)`);
  if (process.argv.includes("--gate") && gated < GATE) {
    console.error(`The core is below the ${GATE}x real-time gate.`);
    process.exitCode = 1;
  }
})();
