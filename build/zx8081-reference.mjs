// Records the current Klive IDE's ZX80/ZX81 core as reference data for the port
// (.ai/plans/ZX80_ZX81_PLAN.md, Q1). It runs that IDE's built zx8081.wasm, so the files say what the C
// core does, and the ZX80/ZX81's ReferenceTests runs the same scenarios on the port.
//
//   node build/zx8081-reference.mjs [path to the current Klive IDE's checkout]
//
// The checkout defaults to ../kliveide. Build its core first (npm run build:zx8081-wasm there).
// The files go to tests/Klive.Emulation.Tests/Zx8081/Reference/.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const checkout = resolve(process.argv[2] ?? join(root, "..", "kliveide"));
const wasmPath = join(checkout, "src/emu/machines/zx8081/wasm/dist/zx8081.wasm");
const romDir = join(root, "src/Klive.Emulation/Machines/Zx8081/Roms");
const programDir = join(root, "tests/Klive.Emulation.Tests/Zx8081/Programs");
const outDir = join(root, "tests/Klive.Emulation.Tests/Zx8081/Reference");

const TRACED_INSTRUCTIONS = 100000;

/* The keys, as the core numbers them: line * 5 + bit */
const KEYS = {
  SHIFT: 0, Z: 1, X: 2, C: 3, V: 4,
  A: 5, S: 6, D: 7, F: 8, G: 9,
  Q: 10, W: 11, E: 12, R: 13, T: 14,
  "1": 15, "2": 16, "3": 17, "4": 18, "5": 19,
  "0": 20, "9": 21, "8": 22, "7": 23, "6": 24,
  P: 25, O: 26, I: 27, U: 28, Y: 29,
  NL: 30, L: 31, K: 32, J: 33, H: 34,
  SPACE: 35, ".": 36, M: 37, N: 38, B: 39
};

/* Each key (or chord) down for 4 frames, then up for 6, from `frame` on; a number waits that many frames */
function typing(chords, frame = 150) {
  const events = [];
  for (const chord of chords) {
    if (typeof chord === "number") {
      frame += chord;
      continue;
    }
    for (const key of chord) events.push({ frame, key: KEYS[key], down: true });
    frame += 4;
    for (const key of chord) events.push({ frame, key: KEYS[key], down: false });
    frame += 6;
  }
  return events;
}

const QUOTE = ["SHIFT", "P"];
const QUOTE_ZX80 = ["SHIFT", "Y"];
const LOAD = [["J"], QUOTE, QUOTE, ["NL"]];
/* 10 PRINT "HI": P is PRINT in K mode */
const LINE_HI = [["1"], ["0"], ["P"], QUOTE, ["H"], ["I"], QUOTE, ["NL"]];
const SAVE_HI = [["S"], QUOTE, ["H"], ["I"], QUOTE, ["NL"]];

const ZX81 = { isZx81: true, hasZx81Rom: true, ramKb: 16, isNtsc: false };
const ZX80 = { isZx81: false, hasZx81Rom: false, ramKb: 16, isNtsc: false };

const scenarios = [
  { name: "zx81-boot", model: ZX81, frames: 200, instructions: true },
  { name: "zx81-1k-boot", model: { ...ZX81, ramKb: 1 }, frames: 120 },
  { name: "zx81-64k-boot", model: { ...ZX81, ramKb: 64 }, frames: 200 },
  { name: "zx81-ntsc-boot", model: { ...ZX81, isNtsc: true }, frames: 200 },
  { name: "zx81-4x-boot", model: ZX81, multiplier: 4, frames: 120 },
  /* A program that runs forever, in SLOW mode: the NMIs interrupt every kind of instruction */
  {
    name: "zx81-program",
    model: ZX81,
    frames: 500,
    /* 10 LET A=RND, 20 GOTO 10, RUN */
    keys: typing([
      ["1"], ["0"], ["L"], ["A"], ["SHIFT", "L"], ["SHIFT", "NL"], ["T"], ["NL"], 50,
      ["2"], ["0"], ["G"], ["1"], ["0"], ["NL"], 50, ["R"], ["NL"]
    ])
  },
  /* FAST, then a program with no picture at all */
  {
    name: "zx81-fast-mode",
    model: ZX81,
    frames: 400,
    keys: typing([["SHIFT", "F"], ["NL"], 50, ["1"], ["0"], ["G"], ["1"], ["0"], ["NL"], 50, ["R"], ["NL"]])
  },
  { name: "zx81-tape-fast", model: ZX81, frames: 400, tape: "hrg.p", fastLoad: true, keys: typing(LOAD) },
  { name: "zx81-tape-real", model: ZX81, frames: 700, tape: "minimal.p", keys: typing(LOAD) },
  {
    name: "zx81-machine-code",
    model: ZX81,
    frames: 500,
    tape: "dezog-sample.p",
    fastLoad: true,
    keys: [...typing(LOAD), ...typing([["S"]], 400)]
  },
  { name: "zx81-save-fast", model: ZX81, frames: 450, fastLoad: true, keys: [...typing(LINE_HI), ...typing(SAVE_HI, 300)] },
  { name: "zx81-save-real", model: ZX81, frames: 2000, keys: [...typing(LINE_HI), ...typing(SAVE_HI, 300)] },
  { name: "zx80-boot", model: ZX80, frames: 200, instructions: true },
  { name: "zx80-1k-boot", model: { ...ZX80, ramKb: 1 }, frames: 100 },
  { name: "zx80-8krom-boot", model: { ...ZX80, hasZx81Rom: true }, frames: 200 },
  {
    name: "zx80-program",
    model: ZX80,
    frames: 400,
    /* 10 PRINT "HI", RUN */
    keys: typing([["1"], ["0"], ["O"], QUOTE_ZX80, ["H"], ["I"], QUOTE_ZX80, ["NL"], 50, ["R"], ["NL"]])
  },
  { name: "zx80-tape-fast", model: ZX80, frames: 250, tape: "hi.o", fastLoad: true, keys: typing([["W"], ["NL"]]) },
  { name: "zx80-tape-real", model: ZX80, frames: 400, tape: "hi.o", keys: typing([["W"], ["NL"]]) },
  { name: "zx80-8krom-tape", model: { ...ZX80, hasZx81Rom: true }, frames: 350, tape: "BASE.p", fastLoad: true, keys: typing(LOAD) }
];

function fnv1a(bytes, hash = 0x811c9dc5) {
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

async function createMachine(scenario) {
  const module = new WebAssembly.Module(readFileSync(wasmPath));
  const { exports: x } = await WebAssembly.instantiate(module, {});
  const { isZx81, hasZx81Rom, ramKb, isNtsc } = scenario.model;
  x.zx8081Configure(isZx81 ? 1 : 0, hasZx81Rom ? 1 : 0, ramKb, isNtsc ? 1 : 0);
  const rom = readFileSync(join(romDir, hasZx81Rom ? "zx81.rom" : "zx80.rom"));
  new Uint8Array(x.memory.buffer, x.zx8081RomPtr(), rom.length).set(rom);
  x.zx8081SetTargetClockMultiplier(scenario.multiplier ?? 1);
  x.zx8081HardReset();
  x.zx8081TapeSetFastLoad(scenario.fastLoad ? 1 : 0);
  if (scenario.tape) {
    /* A .p file's bytes come after the nameless program's marker */
    const file = readFileSync(join(programDir, scenario.tape));
    const bytes = /\.p$/i.test(scenario.tape) ? [0x80, ...file] : [...file];
    new Uint8Array(x.memory.buffer, x.zx8081TapeDataPtr(), bytes.length).set(bytes);
    x.zx8081TapeSetLength(bytes.length);
    x.zx8081TapeSetPlaying(1);
  }
  return x;
}

const u16 = (v) => v & 0xffff;

function cpuState(x) {
  return {
    pc: u16(x.zx8081GetCpuPc()), sp: u16(x.zx8081GetCpuSp()),
    af: u16(x.zx8081GetCpuAf()), bc: u16(x.zx8081GetCpuBc()), de: u16(x.zx8081GetCpuDe()), hl: u16(x.zx8081GetCpuHl()),
    afAlt: u16(x.zx8081GetCpuAfAlt()), bcAlt: u16(x.zx8081GetCpuBcAlt()),
    deAlt: u16(x.zx8081GetCpuDeAlt()), hlAlt: u16(x.zx8081GetCpuHlAlt()),
    ix: u16(x.zx8081GetCpuIx()), iy: u16(x.zx8081GetCpuIy()), ir: u16(x.zx8081GetCpuIr()), wz: u16(x.zx8081GetCpuWz()),
    iff1: x.zx8081GetCpuIff1() !== 0, iff2: x.zx8081GetCpuIff2() !== 0,
    im: x.zx8081GetCpuInterruptMode(), halted: x.zx8081GetCpuHalted() !== 0,
    tacts: x.zx8081GetTacts() >>> 0
  };
}

/* The frame's state, and what the last SAVE wrote: its name and its program */
function frameRecord(x, frame) {
  const buffer = x.memory.buffer;
  const pixels = x.zx8081GetScreenWidth() * x.zx8081GetScreenHeight();
  const revision = x.zx8081TapeGetSavedRevision();
  return {
    frame,
    ...cpuState(x),
    frames: x.zx8081GetFrames() >>> 0,
    hcounter: x.zx8081GetHcounter(),
    line: x.zx8081GetLineCounter(),
    tvFrames: x.zx8081GetTvFrames(),
    tvLines: x.zx8081GetLastFrameLines(),
    memory: fnv1a(new Uint8Array(buffer, x.zx8081RamPtr(), x.zx8081GetRamCapacity())),
    pixels: fnv1a(new Uint8Array(buffer, x.zx8081PixelBufferPtr(), pixels * 4)),
    tapeFast: x.zx8081TapeGetFastPosition(),
    tapePulse: x.zx8081TapeGetPulsePosition(),
    saves: revision,
    saved: revision === 0
      ? 0
      : fnv1a(
          new Uint8Array(buffer, x.zx8081TapeSavedDataPtr(), x.zx8081TapeGetSavedDataLength()),
          fnv1a(new Uint8Array(buffer, x.zx8081TapeSavedNamePtr(), x.zx8081TapeGetSavedNameLength()))
        )
  };
}

/*
 * One record per instruction: 14 words, the tacts as 32 bits, and a flags byte, little-endian.
 * The file stores the records' bytes by column (every record's byte 0, then every byte 1...), so
 * it compresses to a few kilobytes.
 */
const INSTRUCTION_RECORD = 14 * 2 + 4 + 1;

function instructionTrace(x) {
  const data = Buffer.alloc(TRACED_INSTRUCTIONS * INSTRUCTION_RECORD);
  for (let i = 0; i < TRACED_INSTRUCTIONS; i++) {
    x.zx8081ExecuteInstruction();
    const s = cpuState(x);
    let o = i * INSTRUCTION_RECORD;
    for (const word of [s.pc, s.sp, s.af, s.bc, s.de, s.hl, s.afAlt, s.bcAlt, s.deAlt, s.hlAlt, s.ix, s.iy, s.ir, s.wz]) {
      o = data.writeUInt16LE(word, o);
    }
    o = data.writeUInt32LE(s.tacts, o);
    data.writeUInt8((s.iff1 ? 1 : 0) | (s.iff2 ? 2 : 0) | (s.im << 2) | (s.halted ? 16 : 0), o);
  }
  const columns = Buffer.alloc(data.length);
  let p = 0;
  for (let b = 0; b < INSTRUCTION_RECORD; b++) {
    for (let i = 0; i < TRACED_INSTRUCTIONS; i++) columns[p++] = data[i * INSTRUCTION_RECORD + b];
  }
  return columns;
}

const coreCommit = execFileSync("git", ["-C", checkout, "log", "-1", "--format=%h"], { encoding: "utf8" }).trim();

mkdirSync(outDir, { recursive: true });
for (const scenario of scenarios) {
  const x = await createMachine(scenario);
  const records = [];
  for (let frame = 0; frame < scenario.frames; frame++) {
    for (const e of scenario.keys ?? []) {
      if (e.frame === frame) x.zx8081SetKeyStatus(e.key, e.down ? 1 : 0);
    }
    x.zx8081ExecuteFrame();
    records.push(frameRecord(x, frame));
  }
  const { instructions, ...settings } = scenario;
  const file = { core: coreCommit, ...settings, keys: scenario.keys ?? [], records };
  /* Compressed, as the instruction traces are */
  writeFileSync(join(outDir, `${scenario.name}.json.gz`), gzipSync(JSON.stringify(file) + "\n", { level: 9 }));
  const last = records.at(-1);
  console.log(`${scenario.name}: ${records.length} frames, PC ${last.pc.toString(16)}, TV ${last.tvFrames}/${last.tvLines}, saves ${last.saves}, tape ${last.tapeFast}/${last.tapePulse}`);

  if (instructions) {
    const trace = gzipSync(instructionTrace(await createMachine(scenario)), { level: 9 });
    writeFileSync(join(outDir, `${scenario.name}.instructions.bin.gz`), trace);
    console.log(`${scenario.name}: ${TRACED_INSTRUCTIONS} instructions, ${trace.length} bytes`);
  }
}
