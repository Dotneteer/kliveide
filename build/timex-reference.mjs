// Records the current Klive IDE's Timex core as reference data for the port
// (.ai/plans/ZX_SPECTRUM_CLONES_PLAN.md, Q1). It runs that IDE's built zx-timex.wasm, so the files
// say what the C core does, and the Timex's ReferenceTests runs the same scenarios on the port.
//
//   node build/timex-reference.mjs [path to the current Klive IDE's checkout]
//
// The checkout defaults to ../kliveide. Build its core first (npm run build:timex-wasm there).
// The files go to tests/Klive.Emulation.Tests/Timex/Reference/. The machine boots the 48K's ROM, as Klive
// cannot ship the Timex's.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const checkout = resolve(process.argv[2] ?? join(root, "..", "kliveide"));
const wasmPath = join(checkout, "src/emu/machines/timex/wasm/dist/zx-timex.wasm");
const romPath = join(root, "src/Klive.Emulation/Machines/ZxSpectrum48/Roms/sp48.rom");
const outDir = join(root, "tests/Klive.Emulation.Tests/Timex/Reference");
const kitDir = join(root, "tests/Klive.Emulation.Tests/SpectrumTests");

const PIXEL_BUFFER_WORDS = 704 * (288 + 4);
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

/* A program's bytes from its lines: a label or null, and bytes, a label's relative offset, or its .lo and .hi */
function assemble(frame, org, lines) {
  const labels = {};
  let address = org;
  for (const [label, bytes] of lines) {
    if (label) labels[label] = address;
    address += bytes.length;
  }
  const code = [];
  address = org;
  for (const [, bytes] of lines) {
    const next = address + bytes.length;
    for (const b of bytes) {
      if (typeof b === "number") code.push(b);
      else if (b.endsWith(".lo")) code.push(labels[b.slice(0, -3)] & 0xff);
      else if (b.endsWith(".hi")) code.push(labels[b.slice(0, -3)] >> 8);
      else {
        const offset = labels[b] - next;
        if (offset < -128 || offset > 127) throw new Error(`${b} is out of a relative jump's reach`);
        code.push(offset & 0xff);
      }
    }
    address = next;
  }
  return { frame, address: org, pc: labels.start, bytes: code };
}

/*
 * The SCLD at work, from frame 120: 64 times a frame it writes port $FF (every mode, ink, and the
 * interrupt's and the bank's bits) and port $FE (border and beeper), and puts what $FF, the Kempston
 * port and the floating bus read into the two display files. Every eighth frame holds the interrupt off
 * over a frame's start. I is $40, so every refresh is contended. It runs from $8000 with the ROM's IM 1
 * handler.
 */
function scldExercise() {
  return assemble(120, 0x8000, [
    ["start", [0xf3]], // di
    [null, [0x31, 0xf0, 0x7f]], // ld sp,#7ff0
    [null, [0x3e, 0x40]], // ld a,#40
    [null, [0xed, 0x47]], // ld i,a
    [null, [0xed, 0x56]], // im 1
    [null, [0x21, 0x00, 0x40]], // ld hl,#4000
    [null, [0x1e, 0x00]], // ld e,0
    [null, [0xfb]], // ei
    ["main", [0x76]], // halt
    [null, [0x06, 0x40]], // ld b,64
    ["step", [0x78]], // ld a,b
    [null, [0x83]], // add a,e
    [null, [0x0f]], // rrca
    [null, [0xd3, 0xff]], // out (#ff),a
    [null, [0xd3, 0xfe]], // out (#fe),a
    [null, [0xdb, 0xff]], // in a,(#ff)
    [null, [0x77]], // ld (hl),a
    [null, [0x23]], // inc hl
    [null, [0xdb, 0x1f]], // in a,(#1f)
    [null, [0x77]], // ld (hl),a
    [null, [0x23]], // inc hl
    [null, [0x0e, 0x20]], // ld c,32
    ["wait", [0x0d]], // dec c
    [null, [0x20, "wait"]], // jr nz,wait
    [null, [0xdb, 0x3f]], // in a,(#3f)
    [null, [0xab]], // xor e
    [null, [0x77]], // ld (hl),a
    [null, [0x23]], // inc hl
    [null, [0x10, "step"]], // djnz step
    [null, [0x7c]], // ld a,h
    [null, [0xfe, 0x7b]], // cp #7b
    [null, [0x38, 0x02]], // jr c,+2
    [null, [0x26, 0x40]], // ld h,#40
    [null, [0x1c]], // inc e
    [null, [0x7b]], // ld a,e
    [null, [0xe6, 0x07]], // and 7
    [null, [0x20, "last"]], // jr nz,last
    [null, [0x7b]], // ld a,e
    [null, [0xf6, 0x40]], // or #40
    [null, [0xd3, 0xff]], // out (#ff),a
    [null, [0x01, 0x00, 0x0b]], // ld bc,#0b00
    ["hold", [0x0b]], // dec bc
    [null, [0x78]], // ld a,b
    [null, [0xb1]], // or c
    [null, [0x20, "hold"]], // jr nz,hold
    ["last", [0x7b]], // ld a,e
    [null, [0xe6, 0x3f]], // and #3f
    [null, [0xd3, 0xff]], // out (#ff),a
    [null, [0x18, "main"]] // jr main
  ]);
}

/*
 * The 2068s' hardware at work, from frame 120: 64 times a frame it writes ports $FF, $FE and $F4, so that
 * every chunk but its own comes from HOME, the DOCK and the EXROM in turns; it selects an AY register, writes
 * it and reads it back, reads the joysticks, and reads and writes the chunks. Chunk 0 has the 48K ROM's
 * code in all three banks, so the interrupt runs from each. Its code and its stack are in chunk 4.
 */
function exercise2068() {
  const step = [
    [0x78, 0x83, 0x0f], // ld a,b; add a,e; rrca
    [0xd3, 0xff, 0xd3, 0xfe], // out (#ff),a; out (#fe),a
    [0x07, 0x07, 0xe6, 0xef], // rlca; rlca; and #ef
    [0xd3, 0xf4, 0xdb, 0xf4], // out (#f4),a; in a,(#f4)
    [0x77, 0x23], // ld (hl),a; inc hl
    [0x78, 0xe6, 0x1f, 0xd3, 0xf5], // ld a,b; and #1f; out (#f5),a
    [0x7d, 0xab, 0xd3, 0xf6], // ld a,l; xor e; out (#f6),a
    [0xc5, 0x0e, 0xf6, 0xed, 0x78], // push bc; ld c,#f6; in a,(c)
    [0x77, 0x23], // ld (hl),a; inc hl
    [0x3e, 0x0e, 0xd3, 0xf5, 0xed, 0x78], // ld a,14; out (#f5),a; in a,(c)
    [0xc1, 0x77, 0x23], // pop bc; ld (hl),a; inc hl
    [0xcb, 0xfc, 0x7e, 0x3c, 0x77, 0xcb, 0xbc], // set 7,h; ld a,(hl); inc a; ld (hl),a; res 7,h
    [0x3a, 0x23, 0xa1, 0x3c, 0x32, 0x23, 0xa1], // ld a,(#a123); inc a; ld (#a123),a
    [0x77, 0x23], // ld (hl),a; inc hl
    [0x3a, 0x23, 0x21, 0x77, 0x23], // ld a,(#2123); ld (hl),a; inc hl
    [0xdb, 0x3f, 0x77, 0x23] // in a,(#3f); ld (hl),a; inc hl
  ];
  return assemble(120, 0x8000, [
    ["start", [0xf3]], // di
    [null, [0x31, 0xf0, 0x9f]], // ld sp,#9ff0
    [null, [0xed, 0x56]], // im 1
    [null, [0x21, 0x00, 0x40]], // ld hl,#4000
    [null, [0x1e, 0x00]], // ld e,0
    [null, [0xfb]], // ei
    ["main", [0x76]], // halt
    [null, [0x06, 0x40]], // ld b,64
    ["step", step.flat()],
    [null, [0x10, "step"]], // djnz step
    [null, [0x7c]], // ld a,h
    [null, [0xfe, 0x79]], // cp #79
    [null, [0x38, 0x02]], // jr c,+2
    [null, [0x26, 0x40]], // ld h,#40
    [null, [0x1c]], // inc e
    [null, [0x7b]], // ld a,e
    [null, [0xe6, 0xbf]], // and #bf
    [null, [0xd3, 0xff]], // out (#ff),a
    [null, [0x18, "main"]] // jr main
  ]);
}

/* The exercise's cartridge, a .dck header's types: ROM in chunks 0 and 5, RAM in 2, 3 and 6, of which 3 has contents */
const CARTRIDGE = [2, 0, 1, 3, 0, 2, 1, 0];

/* The contents of a cartridge's chunk: 48K ROM code in chunk 0, a pattern in the others */
function chunkImage(chunk, rom) {
  return Uint8Array.from({ length: 0x2000 }, (_, i) => (chunk === 0 ? rom[i] : (i * 7 + chunk * 31) & 0xff));
}

const TAPE = "border-time/Border Time (2011-08-20)(Bobrowski, Jan)[!].tap";

const scenarios = [
  { name: "tc2048-boot", frames: 200, instructions: true },
  {
    name: "tc2048-print",
    frames: 250,
    /* PRINT 1+1, ENTER: P is PRINT in K mode; SYMBOL SHIFT and K is + */
    keys: typing([["P"], ["1"], ["SYM", "K"], ["1"], ["ENTER"]])
  },
  /* LOAD "" and ENTER with a tape in the deck: J is LOAD in K mode; SYMBOL SHIFT and P is the quote */
  {
    name: "tc2048-tape-fast",
    frames: 400,
    tape: TAPE,
    fastLoad: true,
    keys: typing([["J"], ["SYM", "P"], ["SYM", "P"], ["ENTER"]])
  },
  { name: "tc2048-scld", frames: 400, kempston: 0x15, program: scldExercise() },
  { name: "tc2048-scld-late", frames: 200, lateTiming: true, program: scldExercise() },
  { name: "tc2048-scld-4x", frames: 200, multiplier: 4, program: scldExercise() },
  { name: "ts2068-boot", model: 2, frames: 200 },
  /* With exrom, the EXROM is the 48K ROM's first 8K: its tape routines are at the same addresses there */
  ...[
    { name: "ts2068-exercise", model: 2, frames: 400 },
    { name: "tc2068-exercise", model: 1, frames: 300 },
    { name: "tc2068-exercise-late", model: 1, frames: 200, lateTiming: true },
    { name: "ts2068-exercise-4x", model: 2, frames: 200, multiplier: 4 }
  ].map((s) => ({ ...s, exrom: true, cartridge: CARTRIDGE, joysticks: [0x15, 0x0a], program: exercise2068() })),
  /* The tape's traps in the EXROM, which $F4 and $FF put at $0000 */
  {
    name: "ts2068-tape-exrom",
    model: 2,
    frames: 400,
    exrom: true,
    tapeInExrom: true,
    ports: [{ frame: 120, port: 0xff, value: 0x80 }, { frame: 120, port: 0xf4, value: 0x01 }],
    tape: TAPE,
    fastLoad: true,
    keys: typing([["J"], ["SYM", "P"], ["SYM", "P"], ["ENTER"]])
  },
  /* ... and with HOME there, where the same addresses are not the traps' */
  {
    name: "ts2068-tape-not-exrom",
    model: 2,
    frames: 300,
    exrom: true,
    tapeInExrom: true,
    tape: TAPE,
    fastLoad: true,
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
  x.timexHardReset(scenario.model ?? 0);
  if (scenario.exrom) for (let i = 0; i < 0x2000; i++) x.timexUploadExromByte(i, rom[i]);
  if (scenario.tapeInExrom) x.timexSetTapeTraps(0x056c, 0x05b6, 0x05e2, 0x04c2, 1);
  scenario.cartridge?.forEach((type, chunk) => {
    if (type & 2) new Uint8Array(x.memory.buffer, x.timexDockPtr() + chunk * 0x2000, 0x2000).set(chunkImage(chunk, rom));
    x.timexDockSetChunkType(chunk, type);
  });
  scenario.joysticks?.forEach((pins, player) => x.timexSetJoystick(player, pins));
  x.timexSetKempston(scenario.kempston ?? 0);
  x.sp48SetTargetClockMultiplier(scenario.multiplier ?? 1);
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

/* What the 2068s have more: port $F4, the AY's output, and the 64K the CPU sees */
function record2068(x) {
  const view = new Uint8Array(MEMORY_SIZE);
  for (let i = 0; i < MEMORY_SIZE; i++) view[i] = x.sp48ReadMemory(i);
  return { portF4: x.timexGetPortF4(), ayOutput: x.timexGetPsgCurrentOutput(), view: fnv1a(view) };
}

function frameRecord(x, frame, model) {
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
    portFf: x.timexGetPortFf(),
    interrupts: x.sp48GetInterruptsRaised(),
    memory: fnv1a(memory),
    pixels: fnv1a(pixels),
    audioSamples: sampleCount,
    audio: fnv1a(audio),
    ...(model ? record2068(x) : {})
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

mkdirSync(outDir, { recursive: true });
for (const scenario of scenarios) {
  const x = await createMachine(scenario);
  if (scenario.tape) insertTape(x, scenario.tape, scenario.fastLoad);
  const records = [];
  for (let frame = 0; frame < scenario.frames; frame++) {
    for (const e of scenario.keys ?? []) {
      if (e.frame === frame) x.sp48SetKeyStatus(e.key, e.down ? 1 : 0);
    }
    if (scenario.program?.frame === frame) {
      const { address, bytes, pc } = scenario.program;
      bytes.forEach((b, i) => x.sp48WriteMemory(address + i, b));
      x.sp48SetCpuPc(pc);
    }
    for (const p of scenario.ports ?? []) {
      if (p.frame === frame) x.sp48WritePort(p.port, p.value);
    }
    x.sp48ExecuteFrame();
    records.push(frameRecord(x, frame, scenario.model));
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
