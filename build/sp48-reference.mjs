// Records the current Klive IDE's ZX Spectrum 48K core as reference data for the port
// (.ai/plans/ZX_SPECTRUM_48_PLAN.md, Q4). It runs that IDE's built zx-spectrum48.wasm, so the
// files say what the C core does, and ReferenceTests runs the same scenarios on the port.
//
//   node build/sp48-reference.mjs [path to the current Klive IDE's checkout]
//
// The checkout defaults to ../kliveide. Build its core first (npm run build:sp48-wasm there).
// The files go to tests/Klive.Emulation.Tests/ZxSpectrum48/Reference/.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const checkout = resolve(process.argv[2] ?? join(root, "..", "kliveide"));
const wasmPath = join(checkout, "src/emu/machines/zxSpectrum48/wasm/dist/zx-spectrum48.wasm");
const romPath = join(root, "src/Klive.Emulation/Machines/ZxSpectrum48/Roms/sp48.rom");
const outDir = join(root, "tests/Klive.Emulation.Tests/ZxSpectrum48/Reference");
const kitDir = join(root, "tests/Klive.Emulation.Tests/SpectrumTests");

const PIXEL_BUFFER_WORDS = 352 * (288 + 4);
const MEMORY_SIZE = 0x10000;
const TRACED_INSTRUCTIONS = 100000;

/* The keys, as the core numbers them: line * 5 + bit */
const KEYS = {
  CAPS: 0, Z: 1, X: 2, C: 3, V: 4,
  A: 5, S: 6, D: 7, F: 8, G: 9,
  Q: 10, W: 11, E: 12, R: 13, T: 14,
  "1": 15, "2": 16, "3": 17, "4": 18, "5": 19,
  "0": 20, "9": 21, "8": 22, "7": 23, "6": 24,
  P: 25, O: 26, I: 27, U: 28, Y: 29,
  ENTER: 30, L: 31, K: 32, J: 33, H: 34,
  SPACE: 35, SYM: 36, M: 37, N: 38, B: 39
};

/* Each key (or chord) down for 4 frames, then up for 4, from frame 150 */
function typing(chords) {
  const events = [];
  let frame = 150;
  for (const chord of chords) {
    for (const key of chord) events.push({ frame, key: KEYS[key], down: true });
    frame += 4;
    for (const key of chord) events.push({ frame, key: KEYS[key], down: false });
    frame += 4;
  }
  return events;
}

const scenarios = [
  { name: "boot-pal48", model: "Pal48", frames: 200, instructions: true },
  { name: "boot-ntsc48", model: "Ntsc48", frames: 200 },
  { name: "boot-pal16", model: "Pal16", frames: 200 },
  { name: "boot-pal48-late", model: "Pal48", lateTiming: true, frames: 200 },
  {
    name: "basic-print",
    model: "Pal48",
    frames: 250,
    /* PRINT 1+1, ENTER: P is PRINT in K mode; SYMBOL SHIFT and K is + */
    keys: typing([["P"], ["1"], ["SYM", "K"], ["1"], ["ENTER"]])
  },
  /* LOAD "" and ENTER with a tape in the deck: J is LOAD in K mode; SYMBOL SHIFT and P is the quote */
  {
    name: "tape-fast",
    model: "Pal48",
    frames: 400,
    tape: "border-time/Border Time (2011-08-20)(Bobrowski, Jan)[!].tap",
    fastLoad: true,
    keys: typing([["J"], ["SYM", "P"], ["SYM", "P"], ["ENTER"]])
  },
  {
    name: "tape-real",
    model: "Pal48",
    frames: 1400,
    tape: "border-time/Border Time (2011-08-20)(Bobrowski, Jan)[!].tap",
    fastLoad: false,
    keys: typing([["J"], ["SYM", "P"], ["SYM", "P"], ["ENTER"]])
  }
];

/* A .tap file's blocks: each a 16-bit length, then the bytes */
function tapBlocks(file) {
  const bytes = readFileSync(join(kitDir, file));
  const blocks = [];
  for (let i = 0; i < bytes.length; ) {
    const length = bytes[i] | (bytes[i + 1] << 8);
    blocks.push(bytes.subarray(i + 2, i + 2 + length));
    i += 2 + length;
  }
  return blocks;
}

/* Puts a tape in the deck as the current Klive IDE does: its blocks with the ROM's timing */
function insertTape(x, file, fastLoad) {
  const blocks = tapBlocks(file);
  const total = blocks.reduce((sum, b) => sum + b.length, 0);
  x.sp48TapeBeginUpload(blocks.length, total);
  let offset = 0;
  blocks.forEach((block, i) => {
    for (let j = 0; j < block.length; j++) x.sp48TapeWriteData(offset + j, block[j]);
    x.sp48TapeSetBlock(i, offset, block.length, 1000, 2168, 667, 735, 855, 1710, 947, 8, 0);
    offset += block.length;
  });
  x.sp48TapeFinishUpload();
  x.sp48TapeSetFastLoad(fastLoad ? 1 : 0);
}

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
  const rom = readFileSync(romPath);
  for (let i = 0; i < rom.length; i++) x.sp48UploadRomByte(i, rom[i]);
  x.sp48SetLateTiming(scenario.lateTiming ? 1 : 0);
  x.sp48HardReset(scenario.model === "Pal16" ? 1 : 0, scenario.model === "Ntsc48" ? 1 : 0);
  return x;
}

const u16 = (v) => v & 0xffff;

function cpuState(x) {
  return {
    pc: u16(x.sp48GetCpuPc()), sp: u16(x.sp48GetCpuSp()),
    af: u16(x.sp48GetCpuAf()), bc: u16(x.sp48GetCpuBc()), de: u16(x.sp48GetCpuDe()), hl: u16(x.sp48GetCpuHl()),
    afAlt: u16(x.sp48GetCpuAfAlt()), bcAlt: u16(x.sp48GetCpuBcAlt()),
    deAlt: u16(x.sp48GetCpuDeAlt()), hlAlt: u16(x.sp48GetCpuHlAlt()),
    ix: u16(x.sp48GetCpuIx()), iy: u16(x.sp48GetCpuIy()), ir: u16(x.sp48GetCpuIr()), wz: u16(x.sp48GetCpuWz()),
    iff1: x.sp48GetCpuIff1() !== 0, iff2: x.sp48GetCpuIff2() !== 0,
    im: x.sp48GetCpuInterruptMode(), halted: x.sp48GetCpuHalted() !== 0,
    tacts: x.sp48GetTacts() >>> 0
  };
}

function frameRecord(x, frame) {
  const buffer = x.memory.buffer;
  const memory = new Uint8Array(buffer, x.sp48MemoryPtr(), MEMORY_SIZE);
  const pixels = new Uint8Array(buffer, x.sp48PixelBufferPtr(), PIXEL_BUFFER_WORDS * 4);
  const sampleCount = x.sp48GetAudioSampleCount();
  const audio = new Uint8Array(buffer, x.sp48AudioSamplesPtr(), sampleCount * 4);
  return {
    frame,
    ...cpuState(x),
    frames: x.sp48GetFrames() >>> 0,
    border: x.sp48GetBorderColor(),
    memory: fnv1a(memory),
    pixels: fnv1a(pixels),
    audioSamples: sampleCount,
    audio: fnv1a(audio)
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
    x.sp48ExecuteInstruction();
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

for (const scenario of scenarios) {
  const x = await createMachine(scenario);
  if (scenario.tape) insertTape(x, scenario.tape, scenario.fastLoad);
  const records = [];
  for (let frame = 0; frame < scenario.frames; frame++) {
    for (const e of scenario.keys ?? []) {
      if (e.frame === frame) x.sp48SetKeyStatus(e.key, e.down ? 1 : 0);
    }
    x.sp48ExecuteFrame();
    records.push(frameRecord(x, frame));
  }
  const { instructions, ...settings } = scenario;
  const file = { core: coreCommit, ...settings, keys: scenario.keys ?? [], records };
  writeFileSync(join(outDir, `${scenario.name}.json`), JSON.stringify(file, null, 0) + "\n");
  console.log(`${scenario.name}: ${records.length} frames`);

  if (instructions) {
    const trace = gzipSync(instructionTrace(await createMachine(scenario)), { level: 9 });
    writeFileSync(join(outDir, `${scenario.name}.instructions.bin.gz`), trace);
    console.log(`${scenario.name}: ${TRACED_INSTRUCTIONS} instructions, ${trace.length} bytes`);
  }
}
