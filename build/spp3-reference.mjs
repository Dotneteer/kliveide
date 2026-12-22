// Records the current Klive IDE's ZX Spectrum +2A/+3 core as reference data for the port
// (.ai/plans/ZX_SPECTRUM_P3_PLAN.md, Q2). It runs that IDE's built zx-spectrum-p3e.wasm, so the
// files say what the C core does, and ReferenceTests runs the same scenarios on the port.
//
//   node build/spp3-reference.mjs [path to the current Klive IDE's checkout]
//
// The checkout defaults to ../kliveide. Build its core first (node dev/scripts/build-spp3e-wasm.cjs there).
// The files go to tests/Klive.Emulation.Tests/ZxSpectrumP3/Reference/.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const checkout = resolve(process.argv[2] ?? join(root, "..", "kliveide"));
const wasmPath = join(checkout, "src/emu/machines/zxSpectrumP3e/wasm/dist/zx-spectrum-p3e.wasm");
const romFolder = join(root, "src/Klive.Emulation/Machines/ZxSpectrumP3/Roms");
const outDir = join(root, "tests/Klive.Emulation.Tests/ZxSpectrumP3/Reference");
const kitDir = join(root, "tests/Klive.Emulation.Tests/SpectrumTests");

const BANK_SIZE = 0x4000;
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

/* The start-up menu's cursor down: CAPS SHIFT and 6 */
const DOWN = ["CAPS", "6"];

/*
 * Each key (or chord) down for 4 frames, then up for 4, from frame 150; a number waits that many
 * frames, for a screen to be drawn
 */
function typing(chords) {
  const events = [];
  let frame = 150;
  for (const chord of chords) {
    if (typeof chord === "number") {
      frame += chord;
      continue;
    }
    for (const key of chord) events.push({ frame, key: KEYS[key], down: true });
    frame += 4;
    for (const key of chord) events.push({ frame, key: KEYS[key], down: false });
    frame += 4;
  }
  return events;
}

/* The routine's offset in banks 1, 5 and 7: one of them is at $4000 in every layout, so it is at $7000 */
const ROUTINE_OFFSET = 0x3000;
/* The paging it leaves: $1FFD bit 2 and $7FFD bit 4 select ROM 3, whose IM 1 handler runs */
const NORMAL_1FFD = 0x04;

/*
 * The 128K script's exercise for this machine: border stripes, screen writes, the gate array's
 * floating bus, $7FFD's banks and shadow screen, the AY and the beeper; and, in a routine that
 * lies in banks 1, 5 and 7, reads of all four ROMs and reads and writes of the four slots in each
 * of $1FFD's all-RAM layouts. Every frame is a little different (E). It runs from $8000.
 */
function pagingExercise() {
  const main = assemble(0x8000, [
    ["start", [0xf3]], // di
    [null, [0x31, 0xf0, 0x7f]], // ld sp,#7ff0
    [null, [0x01, 0xfd, 0x1f]], // ld bc,#1ffd
    [null, [0x3e, NORMAL_1FFD]], // ld a,4
    [null, [0xed, 0x79]], // out (c),a
    [null, [0x06, 0x7f]], // ld b,#7f
    [null, [0x3e, 0x10]], // ld a,#10
    [null, [0xed, 0x79]], // out (c),a
    /* 48 BASIC's mode: else ROM 3's handler pages by BANKM, to time the disk motor */
    [null, [0xfd, 0xcb, 0x01, 0xa6]], // res 4,(iy+1)
    [null, [0xed, 0x56]], // im 1
    [null, [0xfb]], // ei
    [null, [0x1e, 0x00]], // ld e,0
    ["main", [0x76]], // halt
    [null, [0x06, 0x20]], // ld b,32
    ["stripe", [0x78]], // ld a,b
    [null, [0xe6, 0x07]], // and 7
    [null, [0xd3, 0xfe]], // out (#fe),a
    [null, [0x0e, 0x14]], // ld c,20
    ["w1", [0x0d]], // dec c
    [null, [0x20, "w1"]], // jr nz,w1
    [null, [0x10, "stripe"]], // djnz stripe
    [null, [0x21, 0x00, 0x40]], // ld hl,#4000
    [null, [0x06, 0x00]], // ld b,0
    ["fill", [0x7b]], // ld a,e
    [null, [0x85]], // add a,l
    [null, [0x77]], // ld (hl),a
    [null, [0x23]], // inc hl
    [null, [0x10, "fill"]], // djnz fill
    [null, [0x21, 0x00, 0x58]], // ld hl,#5800
    [null, [0x06, 0x40]], // ld b,64
    ["attr", [0x73]], // ld (hl),e
    [null, [0x23]], // inc hl
    [null, [0x10, "attr"]], // djnz attr
    /* The floating bus, over a few lines: $0FFD is a port of nothing else */
    [null, [0x01, 0xfd, 0x0f]], // ld bc,#0ffd
    [null, [0x2e, 0xc8]], // ld l,200
    ["fb", [0xed, 0x78]], // in a,(c)
    [null, [0x82]], // add a,d
    [null, [0x57]], // ld d,a
    [null, [0x2d]], // dec l
    [null, [0x20, "fb"]], // jr nz,fb
    [null, [0x7a]], // ld a,d
    [null, [0x32, "fbsum.lo", "fbsum.hi"]], // ld (fbsum),a
    [null, [0xf3]], // di
    [null, [0xdd, 0x21, "back.lo", "back.hi"]], // ld ix,back
    [null, [0xc3, ROUTINE_OFFSET & 0xff, 0x40 | (ROUTINE_OFFSET >> 8)]], // jp #7000
    ["back", [0xfb]], // ei
    [null, [0x7b]], // ld a,e
    [null, [0xe6, 0x0f]], // and #0f
    [null, [0xf6, 0x10]], // or #10
    [null, [0x01, 0xfd, 0x7f]], // ld bc,#7ffd
    [null, [0xed, 0x79]], // out (c),a
    [null, [0x21, 0x00, 0xe0]], // ld hl,#e000
    [null, [0x06, 0x64]], // ld b,100
    ["pg", [0x7e]], // ld a,(hl)
    [null, [0x83]], // add a,e
    [null, [0x77]], // ld (hl),a
    [null, [0x23]], // inc hl
    [null, [0x10, "pg"]], // djnz pg
    [null, [0x01, 0xfd, 0xff]], // ld bc,#fffd
    [null, [0xaf]], // xor a
    [null, [0xed, 0x79]], // out (c),a
    [null, [0x06, 0xbf]], // ld b,#bf
    [null, [0x7b]], // ld a,e
    [null, [0xed, 0x79]], // out (c),a
    [null, [0x06, 0xff]], // ld b,#ff
    [null, [0x3e, 0x07]], // ld a,7
    [null, [0xed, 0x79]], // out (c),a
    [null, [0x06, 0xbf]], // ld b,#bf
    [null, [0x3e, 0x3e]], // ld a,#3e
    [null, [0xed, 0x79]], // out (c),a
    [null, [0x06, 0xff]], // ld b,#ff
    [null, [0x3e, 0x08]], // ld a,8
    [null, [0xed, 0x79]], // out (c),a
    [null, [0x06, 0xbf]], // ld b,#bf
    [null, [0x3e, 0x0f]], // ld a,15
    [null, [0xed, 0x79]], // out (c),a
    [null, [0x06, 0x32]], // ld b,50
    ["bp", [0x78]], // ld a,b
    [null, [0xe6, 0x10]], // and #10
    [null, [0xd3, 0xfe]], // out (#fe),a
    [null, [0x10, "bp"]], // djnz bp
    [null, [0x1c]], // inc e
    [null, [0xc3, "main.lo", "main.hi"]], // jp main
    ["fbsum", [0x00]] // .defb 0
  ]);
  const readRom = [
    [null, [0x3a, 0x01, 0x3d]], // ld a,(#3d01)
    [null, [0x82]], // add a,d
    [null, [0x57]] // ld d,a
  ];
  const page = (high, value) => [
    [null, [0x06, high]], // ld b,high of the port
    [null, [0x3e, value]], // ld a,value
    [null, [0xed, 0x79]] // out (c),a
  ];
  const routine = assemble(0x4000 | ROUTINE_OFFSET, [
    ["start", [0x0e, 0xfd]], // ld c,#fd
    ...page(0x1f, 0x00), ...page(0x7f, 0x00), ...readRom,
    ...page(0x7f, 0x10), ...readRom,
    ...page(0x1f, 0x04), ...readRom,
    ...page(0x7f, 0x00), ...readRom,
    /* The layout: E's low bits in bits 1-2, and bit 0; the motor on */
    [null, [0x7b]], // ld a,e
    [null, [0xe6, 0x03]], // and 3
    [null, [0x87]], // add a,a
    [null, [0xf6, 0x09]], // or 9
    [null, [0x06, 0x1f]], // ld b,#1f
    [null, [0xed, 0x79]], // out (c),a
    [null, [0x21, 0x00, 0x20]], // ld hl,#2000
    [null, [0x06, 0x40]], // ld b,64
    ["slots", [0x7e]], // ld a,(hl)
    [null, [0x82]], // add a,d
    [null, [0x77]], // ld (hl),a
    [null, [0x57]], // ld d,a
    [null, [0x7c]], // ld a,h
    [null, [0xc6, 0x40]], // add a,#40
    [null, [0x67]], // ld h,a
    [null, [0x2c]], // inc l
    [null, [0x10, "slots"]], // djnz slots
    /* The floating bus in the layout */
    [null, [0x06, 0x0f]], // ld b,#0f
    [null, [0xed, 0x78]], // in a,(c)
    [null, [0x32, 0x00, 0x60]], // ld (#6000),a
    ...page(0x1f, NORMAL_1FFD), ...page(0x7f, 0x10),
    [null, [0xdd, 0xe9]] // jp (ix)
  ]);
  return {
    frame: 150,
    address: 0x8000,
    pc: main.labels.start,
    bytes: main.code,
    banks: [1, 5, 7].map((bank) => ({ bank, offset: ROUTINE_OFFSET, bytes: routine.code }))
  };
}

/* Assembles [label, bytes] lines: a byte is a number, a label's .lo or .hi, or a relative jump's label */
function assemble(org, lines) {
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
  return { code, labels };
}

const tape = "border-time/Border Time (2011-08-20)(Bobrowski, Jan)[!].tap";

const scenarios = [
  { name: "boot", roms: "spp3-41", frames: 200, instructions: true },
  { name: "boot-v40", roms: "spp3-40", frames: 200 },
  { name: "boot-v41-spanish", roms: "spp3-41es", frames: 200 },
  /* The +3E ROMs look for drives, so their menu comes later */
  { name: "boot-plus3e", roms: "spp3e", frames: 350 },
  /* +3 BASIC from the menu, then print 1+1 spelt out */
  {
    name: "basic-plus3-print",
    roms: "spp3-41",
    frames: 420,
    keys: typing([DOWN, ["ENTER"], 40, ["P"], ["R"], ["I"], ["N"], ["T"], ["SPACE"], ["1"], ["SYM", "K"], ["1"], ["ENTER"]])
  },
  /* 48 BASIC from the menu, then PRINT 1+1: P is PRINT in K mode; SYMBOL SHIFT and K is + */
  {
    name: "basic48-print",
    roms: "spp3-41",
    frames: 480,
    keys: typing([DOWN, DOWN, DOWN, ["ENTER"], 150, ["P"], ["1"], ["SYM", "K"], ["1"], ["ENTER"]])
  },
  { name: "paging-exercise", roms: "spp3-41", frames: 190, program: pagingExercise() },
  /* The menu's Loader, with a tape in the deck and no drive */
  { name: "tape-fast", roms: "spp3-41", frames: 400, tape, fastLoad: true, keys: typing([["ENTER"]]) },
  { name: "tape-real", roms: "spp3-41", frames: 1400, tape, fastLoad: false, keys: typing([["ENTER"]]) }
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
  x.spp3eTapeBeginUpload(blocks.length, total);
  let offset = 0;
  blocks.forEach((block, i) => {
    for (let j = 0; j < block.length; j++) x.spp3eTapeWriteData(offset + j, block[j]);
    x.spp3eTapeSetBlock(i, offset, block.length, 1000, 2168, 667, 735, 855, 1710, 947, 8, 0);
    offset += block.length;
  });
  x.spp3eTapeFinishUpload();
  x.spp3eTapeSetFastLoad(fastLoad ? 1 : 0);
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
  for (const rom of [0, 1, 2, 3]) {
    const bytes = readFileSync(join(romFolder, `${scenario.roms}-${rom}.rom`));
    for (let i = 0; i < bytes.length; i++) x.spp3eUploadRomByte(rom, i, bytes[i]);
  }
  /* No drive: the disk session comes with the floppy controller. The reset takes the tape out */
  x.spp3eSetFdcEnabledDriveCount(0);
  x.spp3eHardReset();
  return x;
}

const u16 = (v) => v & 0xffff;

function cpuState(x) {
  return {
    pc: u16(x.spp3eGetCpuPc()), sp: u16(x.spp3eGetCpuSp()),
    af: u16(x.spp3eGetCpuAf()), bc: u16(x.spp3eGetCpuBc()), de: u16(x.spp3eGetCpuDe()), hl: u16(x.spp3eGetCpuHl()),
    afAlt: u16(x.spp3eGetCpuAfAlt()), bcAlt: u16(x.spp3eGetCpuBcAlt()),
    deAlt: u16(x.spp3eGetCpuDeAlt()), hlAlt: u16(x.spp3eGetCpuHlAlt()),
    ix: u16(x.spp3eGetCpuIx()), iy: u16(x.spp3eGetCpuIy()), ir: u16(x.spp3eGetCpuIr()), wz: u16(x.spp3eGetCpuWz()),
    iff1: x.spp3eGetCpuIff1() !== 0, iff2: x.spp3eGetCpuIff2() !== 0,
    im: x.spp3eGetCpuInterruptMode(), halted: x.spp3eGetCpuHalted() !== 0,
    tacts: x.spp3eGetTacts() >>> 0
  };
}

function frameRecord(x, frame) {
  const buffer = x.memory.buffer;
  const ram = new Uint8Array(buffer, x.spp3eRamPtr(), 8 * BANK_SIZE);
  const banks = Array.from({ length: 8 }, (_, b) => fnv1a(ram.subarray(b * BANK_SIZE, (b + 1) * BANK_SIZE)));
  /* The picture the host shows: the screen's size from the buffer's start offset */
  const pictureWords = x.spp3eGetScreenWidth() * x.spp3eGetScreenHeight();
  const pixels = new Uint8Array(buffer, x.spp3ePixelBufferPtr() + x.spp3eGetPixelBufferStartOffset() * 4, pictureWords * 4);
  const sampleCount = x.spp3eGetAudioSampleCount();
  const audio = new Uint8Array(buffer, x.spp3eAudioSamplesPtr(), sampleCount * 4);
  return {
    frame,
    ...cpuState(x),
    frames: x.spp3eGetFrames() >>> 0,
    border: x.spp3eGetBorderColor(),
    port7ffd: x.spp3eGetPort7ffd(),
    port1ffd: x.spp3eGetPort1ffd(),
    selectedRom: x.spp3eGetSelectedRom(),
    selectedBank: x.spp3eGetSelectedBank(),
    pagingEnabled: x.spp3eGetPagingEnabled() !== 0,
    shadowScreen: x.spp3eGetUseShadowScreen() !== 0,
    specialPaging: x.spp3eGetInSpecialPagingMode() !== 0,
    lastContended: x.spp3eGetLastContendedValue(),
    lastUlaRead: x.spp3eGetLastUlaReadValue(),
    contentionDelay: x.spp3eGetTotalContentionDelaySinceStart() >>> 0,
    banks,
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
    x.spp3eExecuteInstruction();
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
      if (e.frame === frame) x.spp3eSetKeyStatus(e.key, e.down ? 1 : 0);
    }
    const program = scenario.program;
    if (program && program.frame === frame) {
      program.bytes.forEach((b, i) => x.spp3eWriteMemory(program.address + i, b));
      for (const { bank, offset, bytes } of program.banks) {
        bytes.forEach((b, i) => x.spp3eWriteRamBank(bank, offset + i, b));
      }
      x.spp3eSetCpuPc(program.pc);
    }
    x.spp3eExecuteFrame();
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
