/*
 * Benchmarks the Commodore 64 WASM core (`src/emu/machines/commodore/c64/wasm/README.md`): milliseconds per PAL
 * frame and the multiple of real time, booted to BASIC's READY prompt (the text screen's badlines), and busy: eight
 * sprites over the text screen with three SID voices through the 6581's filter. Each with and without the host's
 * 44.1 kHz samples (the analog path, Accurate filter), three runs, the best kept.
 *
 * M1's gate (COMMODORE_PLAN.md §4.1, the author's decision of 2026-12-01): above 10x real time with sound, the
 * no-sound figure reported beside it; drive 8 (a 1541, its DOS idle without a disk) runs with the C64 since step 6c. Until the core reaches it this
 * script only reports (`--gate` fails below it).
 *
 * Usage: npm run benchmark:c64-wasm [-- --gate]   (builds the artifact first)
 */
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { buildC64Wasm, output } = require("./build-c64-wasm.cjs");
const { REPO_ROOT } = require("./repo-root.cjs");

const ROMS = join(REPO_ROOT, "src/public/roms/commodore");
const FRAMES = 1000;
const RUNS = 3;
const GATE = 10;
/** A PAL frame: 312 lines of 63 cycles at 985 248.6 Hz */
const FRAME_MS = ((312 * 63) / 985_248.6) * 1000;
/** The 6569's chip id for `c64Init` (`c64.c`) */
const CHIP_6569 = 0;

async function machine(sound) {
  const { instance } = await WebAssembly.instantiate(readFileSync(output));
  const x = instance.exports;
  const view = (ptr, size) => new Uint8Array(x.memory.buffer, ptr, size);
  view(x.c64BasicPtr(), 0x2000).set(readFileSync(join(ROMS, "c64-basic-901226-01.rom")).subarray(0, 0x2000));
  view(x.c64KernalPtr(), 0x2000).set(readFileSync(join(ROMS, "c64-kernal-901227-03.rom")).subarray(0, 0x2000));
  view(x.c64ChargenPtr(), 0x1000).set(readFileSync(join(ROMS, "c64-chargen-901225-01.rom")).subarray(0, 0x1000));
  view(x.c64DriveRomPtr(), 0x4000).set(readFileSync(join(ROMS, "1541-dos-325302-01-901229-05.rom")));
  x.c64Init(CHIP_6569);
  if (sound) x.c64SetAudioSampleRate(44_100, 0.9998);
  const frames = (n) => {
    for (let i = 0; i < n; i++) x.c64ExecuteFrame();
  };
  frames(150); // --- READY
  return { x, frames, ram: view(x.c64RamPtr(), 0x10000) };
}

/* Eight sprites (data at $0340, pointers at $07F8) and three voices through the low-pass, then JMP *, at $C000 */
function busy(m) {
  const code = [];
  const sta = (addr, value) => code.push(0xa9, value, 0x8d, addr & 0xff, addr >> 8);
  for (let n = 0; n < 8; n++) {
    sta(0xd000 + 2 * n, 40 + 28 * n);
    sta(0xd001 + 2 * n, 60 + 20 * n);
    sta(0xd027 + n, n + 1);
  }
  sta(0xd015, 0xff);
  for (let v = 0; v < 3; v++) {
    sta(0xd400 + 7 * v, 0x45);
    sta(0xd401 + 7 * v, 0x0d + 3 * v);
    sta(0xd403 + 7 * v, 0x08);
    sta(0xd406 + 7 * v, 0xf0);
    sta(0xd404 + 7 * v, v === 1 ? 0x41 : 0x11);
  }
  sta(0xd416, 0x40);
  sta(0xd417, 0x87);
  sta(0xd418, 0x1f);
  const loop = 0xc000 + code.length;
  code.push(0x4c, loop & 0xff, loop >> 8);
  m.ram.fill(0xaa, 0x0340, 0x0340 + 63);
  m.ram.fill(0x0d, 0x07f8, 0x0800);
  m.ram.set(code, 0xc000);
  m.x.c64SetCpuPc(0, 0xc000); // --- CPU 0, the C64's (the exports take a CPU index, step 7g)
  m.frames(10);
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
  buildC64Wasm();
  const rows = [];
  for (const [label, setup] of [["READY prompt", () => {}], ["8 sprites, 3 filtered voices", busy]]) {
    for (const sound of [false, true]) {
      const m = await machine(sound);
      setup(m);
      const ms = measure(m.frames);
      rows.push({ label: `${label}, ${sound ? "44.1 kHz sound" : "no sound"}`, sound, times: FRAME_MS / ms, ms });
    }
  }
  for (const r of rows) console.log(`${r.label.padEnd(46)} ${r.ms.toFixed(3)} ms/frame  ${r.times.toFixed(1)}x real time`);
  const gated = Math.min(...rows.filter((r) => r.sound).map((r) => r.times));
  console.log(`M1's gate: ${gated.toFixed(1)}x with sound and drive 8 (${GATE}x needed)`);
  if (process.argv.includes("--gate") && gated < GATE) {
    console.error(`The core is below the ${GATE}x real-time gate.`);
    process.exitCode = 1;
  }
})();
