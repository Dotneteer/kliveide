// Records the current Klive IDE's ZX Spectrum 128K core as reference data for the port
// (.ai/plans/ZX_SPECTRUM_128_PLAN.md, Q2) and, on the same core, of the Pentagon 128,
// its Beta 128 and the Scorpion ZS-256 (.ai/plans/ZX_SPECTRUM_CLONES_PLAN.md, Q1, Q4). It runs that IDE's built zx-spectrum128.wasm, so the
// files say what the C core does, and ReferenceTests runs the same scenarios on the port.
//
//   node build/sp128-reference.mjs [path to the current Klive IDE's checkout [names...]]
//
// The checkout defaults to ../kliveide; with names, only those files are written. Build its core first (npm run build:sp128-wasm there).
// The files go to tests/Klive.Emulation.Tests/ZxSpectrum128/Reference/.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const checkout = resolve(process.argv[2] ?? join(root, "..", "kliveide"));
const wasmPath = join(checkout, "src/emu/machines/zxSpectrum128/wasm/dist/zx-spectrum128.wasm");
const romFolder = join(root, "src/Klive.Emulation/Machines/ZxSpectrum128/Roms");
const outDir = join(root, "tests/Klive.Emulation.Tests/ZxSpectrum128/Reference");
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

/* The 128 menu's cursor down: CAPS SHIFT and 6 */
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

/*
 * The golden test's program (the current Klive IDE's test/sp128-hw/timing-exercise.ts): border
 * stripes, screen writes, the floating bus, $7FFD's paging and shadow screen, the AY and the
 * beeper, a little different every frame. It runs from $8000 with the ROM's IM 1 handler. The
 * script assembles it, so the reference file carries its bytes.
 */
function timingExercise() {
  return assemble(120, 0x8000, [
    ["start", [0xf3]], // di
    [null, [0x31, 0xf0, 0x7f]], // ld sp,#7ff0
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
    [null, [0x21, "fbsum.lo", "fbsum.hi"]], // ld hl,fbsum
    [null, [0x06, 0xc8]], // ld b,200
    ["fb", [0xdb, 0xff]], // in a,(#ff)
    [null, [0x86]], // add a,(hl)
    [null, [0x77]], // ld (hl),a
    [null, [0x10, "fb"]], // djnz fb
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
    [null, [0x18, "main"]], // jr main
    ["fbsum", [0x00]] // .defb 0
  ]);
}

/*
 * The Scorpion's paging: a frame for each $7FFD bank with each $1FFD of its bits 0, 1 and 4. It adds to
 * the bytes at $C800 and $0840, so to all sixteen banks, to bank 0 in both places and to the ROMs,
 * which ignore it, and then writes to two ports the Scorpion does not decode as the 128K does.
 */
function scorpionPaging() {
  const add = (label) => [
    [null, [0x06, 0xc8]], // ld b,200
    [label, [0x7e]], // ld a,(hl)
    [null, [0x83]], // add a,e
    [null, [0x77]], // ld (hl),a
    [null, [0x23]], // inc hl
    [null, [0x10, label]] // djnz label
  ];
  return assemble(120, 0x8000, [
    ["start", [0xf3]], // di
    [null, [0x31, 0xf0, 0x7f]], // ld sp,#7ff0
    [null, [0xed, 0x56]], // im 1
    [null, [0x1e, 0x00]], // ld e,0
    ["main", [0xfb]], // ei
    [null, [0x76]], // halt
    [null, [0xf3]], // di
    [null, [0x7b, 0xe6, 0x07, 0xf6, 0x10]], // ld a,e; and 7; or #10
    [null, [0x01, 0xfd, 0x7f, 0xed, 0x79]], // ld bc,#7ffd; out (c),a
    [null, [0x7b, 0x0f, 0x0f, 0x0f, 0xe6, 0x07]], // ld a,e; rrca; rrca; rrca; and 7
    [null, [0xfe, 0x04, 0x38, 0x02, 0xc6, 0x0c]], // cp 4; jr c,+2; add a,12
    [null, [0x01, 0xfd, 0x1f, 0xed, 0x79]], // ld bc,#1ffd; out (c),a
    [null, [0x21, 0x00, 0xc8]], // ld hl,#c800
    ...add("top"),
    [null, [0x21, 0x40, 0x08]], // ld hl,#0840
    ...add("low"),
    [null, [0x01, 0xf9, 0x7f, 0xed, 0x79]], // ld bc,#7ff9; out (c),a
    [null, [0xaf, 0x01, 0xfd, 0x3f, 0xed, 0x79]], // xor a; ld bc,#3ffd; out (c),a: $1FFD here
    [null, [0x1c]], // inc e
    [null, [0x18, "main"]] // jr main
  ]);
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
 * A program that reads a disk through the Beta 128 with the CPU's timing. Its interface code is at
 * $3D00 in a stand-in for the TR-DOS ROM, which Klive cannot ship, so the calls page it in and the
 * returns page it out. It reads the sixteen sectors of side 0 of three cylinders to $9000.
 */
function betaReads() {
  const rom = new Array(0x40).fill(0);
  const wait = [0xdb, 0xff, 0xe6, 0x80, 0x28, 0xfa, 0xdb, 0x1f, 0xc9]; // in a,(#ff); and #80; jr z,-6; in a,(#1f); ret
  /* 3D00: ld a,#5c; out (#ff),a, then the Restore the end of the reset runs */
  [0x3e, 0x5c, 0xd3, 0xff, ...wait].forEach((b, i) => (rom[i] = b));
  /* 3D10: ld a,e; out (#7f),a; ld a,#1c; out (#1f),a: a Seek with verify */
  [0x7b, 0xd3, 0x7f, 0x3e, 0x1c, 0xd3, 0x1f, ...wait].forEach((b, i) => (rom[0x10 + i] = b));
  /*
   * 3D20: ld a,c; out (#5f),a; ld a,#80; out (#1f),a; l: in a,(#ff); bit 6,a; jr nz,d; and #80;
   * jr z,l; in a,(#1f); ret; d: in a,(#7f); ld (hl),a; inc hl; jr l
   */
  [
    0x79, 0xd3, 0x5f, 0x3e, 0x80, 0xd3, 0x1f, 0xdb, 0xff, 0xcb, 0x77, 0x20, 0x07, 0xe6, 0x80, 0x28, 0xf6, 0xdb, 0x1f, 0xc9,
    0xdb, 0x7f, 0x77, 0x23, 0x18, 0xed
  ].forEach((b, i) => (rom[0x20 + i] = b));
  const bytes = [
    0xf3, 0x31, 0xf0, 0x7f, // di; ld sp,#7ff0
    0x01, 0xfd, 0x7f, 0x3e, 0x10, 0xed, 0x79, // ld bc,#7ffd; ld a,#10; out (c),a
    0xcd, 0x00, 0x3d, // call #3d00
    0x21, 0x00, 0x90, 0x1e, 0x00, // ld hl,#9000; ld e,0
    0xcd, 0x10, 0x3d, 0x77, 0x23, 0x0e, 0x01, // c: call #3d10; ld (hl),a; inc hl; ld c,1
    0xcd, 0x20, 0x3d, 0x77, 0x23, 0x0c, 0x79, 0xfe, 0x11, 0x20, 0xf5, // s: call #3d20; ld (hl),a; inc hl; inc c; ld a,c; cp 17; jr nz,s
    0x1c, 0x7b, 0xfe, 0x03, 0x20, 0xe8, // inc e; ld a,e; cp 3; jr nz,c
    0x18, 0xfe // jr $
  ];
  return {
    program: { frame: 120, address: 0x8000, pc: 0x8000, bytes },
    beta128: { address: 0x3d00, bytes: rom, cylinders: 80, sides: 2 }
  };
}

/* A disk's bytes, different in each sector; BetaDisk.Bytes makes the same */
const diskByte = (i) => ((i & 0xff) * 7 + (i >> 8) * 13 + (i >> 16)) & 0xff;

/* Puts a disk in a Beta 128's drive, in the core's layout: by cylinder, two sides, 16 sectors of 256 bytes. A second side it lacks is empty */
function insertBetaDisk(x, drive, cylinders, sides, writable = false) {
  const data = new Uint8Array(x.memory.buffer, x.sp128BetaDiskDataPtr(drive), x.sp128BetaDiskGetCapacity());
  for (let i = 0; i < cylinders * 2 * 16 * 256; i++) data[i] = ((i >> 12) & 1) < sides ? diskByte(i + drive) : 0;
  x.sp128BetaDiskInsert(drive, cylinders, sides, writable ? 0 : 1);
}

/* The checksum of the disk in a drive: its shape and its bytes; 0 for none. BetaDisk.Checksum's twin */
function betaDiskChecksum(x, drive) {
  if (x.sp128BetaDiskGetPresent(drive) === 0) return 0;
  const cylinders = x.sp128BetaDiskGetCylinders(drive);
  const data = new Uint8Array(x.memory.buffer, x.sp128BetaDiskDataPtr(drive), cylinders * 2 * 16 * 256);
  return fnv1a(data, fnv1a([cylinders, x.sp128BetaDiskGetSides(drive)]));
}

/*
 * What a formatter gives Write Track: sixteen sectors with their data. Sector `flaw` says it has 512
 * bytes, so nothing of it is kept. BetaDisk.FormatTrack makes the same.
 */
function formatTrack(cylinder, side, place, flaw) {
  const track = [];
  const fill = (n, b) => { for (let i = 0; i < n; i++) track.push(b); };
  fill(40, 0x4e);
  for (let r = 1; r <= 16; r++) {
    fill(12, 0);
    track.push(0xf5, 0xf5, 0xf5, 0xfe, cylinder, side, r, r === flaw ? 2 : 1, 0xf7);
    fill(22, 0x4e);
    fill(12, 0);
    track.push(0xf5, 0xf5, 0xf5, 0xfb);
    for (let i = 0; i < 256; i++) track.push(diskByte(place + r * 256 + i));
    track.push(0xf7);
    fill(24, 0x4e);
  }
  fill(6400 - track.length, 0x4e);
  return track;
}

const tape = "border-time/Border Time (2011-08-20)(Bobrowski, Jan)[!].tap";

const scenarios = [
  { name: "boot", frames: 200, instructions: true },
  { name: "boot-late", lateTiming: true, frames: 200 },
  /* 128 BASIC from the menu, then PRINT 1+1 spelt out, as its editor takes keywords */
  {
    name: "basic128-print",
    frames: 420,
    keys: typing([DOWN, ["ENTER"], 40, ["P"], ["R"], ["I"], ["N"], ["T"], ["SPACE"], ["1"], ["SYM", "K"], ["1"], ["ENTER"]])
  },
  /*
   * 48 BASIC from the menu, which starts as a 48K does from a reset, then PRINT 1+1: P is PRINT in
   * K mode; SYMBOL SHIFT and K is +
   */
  {
    name: "basic48-print",
    frames: 480,
    keys: typing([DOWN, DOWN, DOWN, ["ENTER"], 150, ["P"], ["1"], ["SYM", "K"], ["1"], ["ENTER"]])
  },
  { name: "timing-exercise", frames: 144, program: timingExercise() },
  /* The menu's Tape Loader, with a tape in the deck */
  { name: "tape-fast", frames: 400, tape, fastLoad: true, keys: typing([["ENTER"]]) },
  { name: "tape-real", frames: 1400, tape, fastLoad: false, keys: typing([["ENTER"]]) },
  /*
   * The Pentagon: its raster, the exercise's writes, stripes and port reads with no contention and no
   * floating bus, late timing, which it ignores, and a tape's pauses on its clock. The boot's first
   * 100,000 instructions are the 128K's to the tact, so they are not recorded again.
   */
  { name: "pentagon-boot", pentagon: true, frames: 200 },
  { name: "pentagon-timing-exercise", pentagon: true, frames: 144, program: timingExercise() },
  { name: "pentagon-timing-exercise-late", pentagon: true, lateTiming: true, frames: 144, program: timingExercise() },
  { name: "pentagon-tape-fast", pentagon: true, frames: 400, tape, fastLoad: true, keys: typing([["ENTER"]]) },
  { name: "pentagon-tape-real", pentagon: true, frames: 700, tape, fastLoad: false, keys: typing([["ENTER"]]) },
  { name: "pentagon-beta128-reads", pentagon: true, frames: 260, ...betaReads() },
  /* The Scorpion: its raster, its floating bus with no contention, its paging, and a tape on its clock */
  { name: "scorpion-boot", scorpion: true, frames: 200 },
  { name: "scorpion-timing-exercise", scorpion: true, frames: 144, program: timingExercise() },
  { name: "scorpion-paging", scorpion: true, frames: 190, program: scorpionPaging() },
  { name: "scorpion-tape-fast", scorpion: true, frames: 400, tape, fastLoad: true, keys: typing([["ENTER"]]) },
  { name: "scorpion-tape-real", scorpion: true, frames: 700, tape, fastLoad: false, keys: typing([["ENTER"]]) },
  { name: "scorpion-beta128-reads", scorpion: true, frames: 260, ...betaReads() }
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
  x.sp128TapeBeginUpload(blocks.length, total);
  let offset = 0;
  blocks.forEach((block, i) => {
    for (let j = 0; j < block.length; j++) x.sp128TapeWriteData(offset + j, block[j]);
    x.sp128TapeSetBlock(i, offset, block.length, 1000, 2168, 667, 735, 855, 1710, 947, 8, 0);
    offset += block.length;
  });
  x.sp128TapeFinishUpload();
  x.sp128TapeSetFastLoad(fastLoad ? 1 : 0);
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
  for (const rom of [0, 1]) {
    const bytes = readFileSync(join(romFolder, `sp128-${rom}.rom`));
    for (let i = 0; i < bytes.length; i++) x.sp128UploadRomByte(rom, i, bytes[i]);
  }
  x.sp128SetLateTiming(scenario.lateTiming ? 1 : 0);
  const beta = scenario.beta128;
  beta?.bytes.forEach((b, i) => x.sp128UploadRomByte(2, beta.address + i, b));
  /* Without its own ROM the Scorpion's service monitor reads $FF, as its host has it */
  if (scenario.scorpion) for (let i = 0; i < BANK_SIZE; i++) x.sp128UploadRomByte(3, i, 0xff);
  /* The model's timing, and its Beta 128; the reset takes the tape out, so it goes in after */
  x.sp128HardReset(scenario.pentagon ? 1 : scenario.scorpion ? 2 : 0, beta ? 1 : 0);
  if (beta) insertBetaDisk(x, 0, beta.cylinders, beta.sides);
  return x;
}

const u16 = (v) => v & 0xffff;

function cpuState(x) {
  return {
    pc: u16(x.sp128GetCpuPc()), sp: u16(x.sp128GetCpuSp()),
    af: u16(x.sp128GetCpuAf()), bc: u16(x.sp128GetCpuBc()), de: u16(x.sp128GetCpuDe()), hl: u16(x.sp128GetCpuHl()),
    afAlt: u16(x.sp128GetCpuAfAlt()), bcAlt: u16(x.sp128GetCpuBcAlt()),
    deAlt: u16(x.sp128GetCpuDeAlt()), hlAlt: u16(x.sp128GetCpuHlAlt()),
    ix: u16(x.sp128GetCpuIx()), iy: u16(x.sp128GetCpuIy()), ir: u16(x.sp128GetCpuIr()), wz: u16(x.sp128GetCpuWz()),
    iff1: x.sp128GetCpuIff1() !== 0, iff2: x.sp128GetCpuIff2() !== 0,
    im: x.sp128GetCpuInterruptMode(), halted: x.sp128GetCpuHalted() !== 0,
    tacts: x.sp128GetTacts() >>> 0
  };
}

function frameRecord(x, frame, scorpion) {
  const buffer = x.memory.buffer;
  const ram = new Uint8Array(buffer, x.sp128RamPtr(), (scorpion ? 16 : 8) * BANK_SIZE);
  const banks = Array.from({ length: scorpion ? 16 : 8 }, (_, b) => fnv1a(ram.subarray(b * BANK_SIZE, (b + 1) * BANK_SIZE)));
  /* The picture the host shows: the screen's size from the buffer's start offset */
  const pictureWords = x.sp128GetScreenWidth() * x.sp128GetScreenHeight();
  const pixels = new Uint8Array(buffer, x.sp128PixelBufferPtr() + x.sp128GetPixelBufferStartOffset() * 4, pictureWords * 4);
  const sampleCount = x.sp128GetAudioSampleCount();
  const audio = new Uint8Array(buffer, x.sp128AudioSamplesPtr(), sampleCount * 4);
  return {
    frame,
    ...cpuState(x),
    frames: x.sp128GetFrames() >>> 0,
    border: x.sp128GetBorderColor(),
    port7ffd: x.sp128GetPort7ffd(),
    ...(scorpion ? { port1ffd: x.sp128GetPort1ffd() } : {}),
    selectedRom: x.sp128GetSelectedRom(),
    selectedBank: x.sp128GetSelectedBank(),
    pagingEnabled: x.sp128GetPagingEnabled() !== 0,
    shadowScreen: x.sp128GetUseShadowScreen() !== 0,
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
    x.sp128ExecuteInstruction();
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

/*
 * The Beta 128's controller alone (Q4): random accesses to its ports at random times, on random
 * disks, mostly for sectors that are there. Wd1793ReferenceTests sends the same. The disks are
 * write-protected, so the writing commands are refused, unless `writable`: then more of the
 * commands write and format, on smaller disks, and never with a drive selected that does not exist,
 * as the C core then writes outside its disks.
 *
 * A step is one of:
 *   ["out", port, value, wait]   writes a port, then lets the tacts pass
 *   ["run", command, pace]       writes a command, then polls the system register every `pace` tacts,
 *                                taking each byte, until INTRQ or five and a half revolutions
 *   ["write", command, pace, place, limit, format]
 *                                the same, giving a byte each time: the disk's pattern from `place`, or
 *                                with `format` ([cylinder, side, flaw]) a formatted track; after
 *                                `limit` bytes it leaves the command alone
 * and what was read or given, with the interface's state after it, and the selected drive's checksum
 * after a write. A case ends with both drives' checksums.
 */
async function betaCommands(seed, writable) {
  const random = (n) => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return (seed >>> 8) % n;
  };
  const oneIn = (n) => random(n) === 0;
  const cases = [];
  for (let number = 0; number < 60; number++) {
    const x = await createMachine({ pentagon: true, beta128: { address: 0, bytes: [0], cylinders: 1, sides: 1 } });
    x.sp128BetaDiskEject(0);
    const multiplier = [1, 1, 1, 2, 4][random(5)];
    x.sp128SetTargetClockMultiplier(multiplier);
    x.sp128ExecuteFrame();
    const disks = [0, 1].map(() =>
      oneIn(8) ? null : { cylinders: (writable ? [1, 2, 3, 6, 12] : [1, 3, 40, 80, 86])[random(5)], sides: 1 + random(2) });
    disks.forEach((disk, drive) => disk && insertBetaDisk(x, drive, disk.cylinders, disk.sides, writable));
    x.sp128BetaSetPaged(1);

    let tacts = x.sp128GetTacts() >>> 0;
    const start = tacts;
    const pass = (t) => x.sp128SetTacts((tacts += t));
    const steps = [];
    const step = (op) => {
      let bytes = 0;
      let hash = 0x811c9dc5;
      if (op[0] === "out") {
        x.sp128WritePort(op[1], op[2]);
        pass(op[3]);
      } else if (op[0] === "write") {
        x.sp128WritePort(0x1f, op[1]);
        const track = op[5] && formatTrack(op[5][0], op[5][1], op[3], op[5][2]);
        const end = tacts + multiplier * 3850000;
        while (tacts < end && bytes < op[4]) {
          const lines = x.sp128ReadPort(0xff);
          if (lines & 0x40) {
            x.sp128WritePort(0x7f, track ? track[bytes] ?? 0x4e : diskByte(op[3] + bytes));
            bytes++;
          } else if (lines & 0x80) break;
          pass(op[2]);
        }
      } else {
        x.sp128WritePort(0x1f, op[1]);
        const end = tacts + multiplier * 3850000;
        while (tacts < end) {
          const lines = x.sp128ReadPort(0xff);
          if (lines & 0x40) {
            hash = fnv1a([x.sp128ReadPort(0x7f)], hash);
            bytes++;
          } else if (lines & 0x80) break;
          pass(op[2]);
        }
      }
      /* GetFdcBusy advances the controller first: GetFdcStatus alone would drop an INTRQ that falls due in it */
      const busy = x.sp128BetaGetFdcBusy();
      steps.push({
        op,
        bytes,
        hash: hash >>> 0,
        tacts: tacts - start,
        state: [
          busy, x.sp128BetaGetFdcStatus(), x.sp128BetaGetFdcTrack(), x.sp128BetaGetFdcSector(), x.sp128BetaGetFdcData(),
          x.sp128BetaGetFdcCommand(), x.sp128BetaGetIntrq(), x.sp128BetaGetDrq(), x.sp128BetaGetSystemRegister(),
          x.sp128BetaGetDriveCylinder(0), x.sp128BetaGetDriveCylinder(1)
        ],
        ...(op[0] === "write" ? { disk: betaDiskChecksum(x, x.sp128BetaGetSystemRegister() & 3) } : {})
      });
    };
    const out = (port, value, wait = random(200) * multiplier) => step(["out", port, value, wait]);
    const run = (command) => step(["run", command, multiplier * (oneIn(6) ? 100 + random(200) : 20 + random(80))]);
    const system = () => 0x4c | (random(!writable && oneIn(10) ? 4 : 2)) | (random(2) << 4);

    out(0xff, system(), 3500 * random(200));
    for (let i = 0; i < 40; i++) {
      const drive = x.sp128BetaGetSystemRegister() & 3;
      const cylinder = drive < 2 ? x.sp128BetaGetDriveCylinder(drive) : 0;
      const cylinders = disks[drive]?.cylinders ?? 10;
      if (writable && !oneIn(3)) {
        const pace = multiplier * (oneIn(8) ? 100 + random(200) : 20 + random(80));
        const limit = oneIn(6) ? random(400) : 100000;
        const place = random(100000);
        if (!oneIn(12)) out(0x3f, cylinder);
        if (oneIn(4)) {
          const side = x.sp128BetaGetSystemRegister() & 0x10 ? 0 : 1;
          step(["write", 0xf0 | (random(2) << 2), pace, place, limit * 10, [cylinder, side, oneIn(3) ? 1 + random(16) : 0]]);
        } else {
          out(0x5f, oneIn(12) ? random(256) : 1 + random(16));
          step(["write", 0xa0 | (random(16) & (oneIn(2) ? 4 : 14)) | (oneIn(4) ? 0x10 : 0), pace, place, limit]);
        }
        if (limit < 400) out(0x1f, 0xd0);
        continue;
      }
      const kind = random(20);
      if (kind < 4) {
        /* Seek, near mostly, for the time it takes */
        out(0x7f, oneIn(8) ? random(100) : Math.min(cylinders, Math.max(0, cylinder - 4 + random(9))));
        run(0x10 | random(oneIn(4) ? 16 : 8) & (oneIn(3) ? 15 : 12));
      } else if (kind === 4) run(random(16));
      else if (kind === 5) run(0x20 + random(96));
      else if (kind < 12) {
        /* Read Sector, with the track register put right mostly */
        if (!oneIn(8)) out(0x3f, cylinder);
        out(0x5f, oneIn(8) ? random(256) : 1 + random(16));
        run(0x80 | (random(16) & (oneIn(2) ? 4 : 14)) | (oneIn(4) ? 0x10 : 0));
      } else if (kind === 12) run(0xc0 | (random(2) << 2));
      else if (kind === 13) run(0xe0 | (random(2) << 2));
      else if (kind === 14) run([0xa0, 0xb0, 0xf0][random(3)]);
      else if (kind === 15) {
        /* A command cut short, with the registers written meanwhile, and Force Interrupt */
        out(0x1f, random(0xd0), random(700000) * multiplier);
        out([0x3f, 0x5f, 0x7f][random(3)], random(256));
        out(0x1f, 0xd0 | random(16), random(oneIn(2) ? 800000 : 200) * multiplier);
      } else if (kind === 16) out(0xff, system() & (oneIn(3) ? ~0x04 : 0xff), random(100000));
      else if (kind === 17) out(0x1f, random(256), random(2000000) * multiplier);
      else if (kind === 18) out([0x1f, 0x3f, 0x5f, 0x7f, 0xff][random(5)], random(256));
      else out(0xff, system(), oneIn(3) ? 12000000 * multiplier : 0);
    }
    cases.push({ multiplier, disks, steps, ...(writable ? { checksums: [0, 1].map((drive) => betaDiskChecksum(x, drive)) } : {}) });
  }
  return cases;
}

const only = process.argv.slice(3);
const wanted = (name) => only.length === 0 || only.includes(name);

const coreCommit = execFileSync("git", ["-C", checkout, "log", "-1", "--format=%h"], { encoding: "utf8" }).trim();
mkdirSync(outDir, { recursive: true });

for (const scenario of scenarios.filter((s) => wanted(s.name))) {
  const x = await createMachine(scenario);
  if (scenario.tape) insertTape(x, scenario.tape, scenario.fastLoad);
  const records = [];
  for (let frame = 0; frame < scenario.frames; frame++) {
    for (const e of scenario.keys ?? []) {
      if (e.frame === frame) x.sp128SetKeyStatus(e.key, e.down ? 1 : 0);
    }
    const program = scenario.program;
    if (program && program.frame === frame) {
      program.bytes.forEach((b, i) => x.sp128WriteMemory(program.address + i, b));
      x.sp128SetCpuPc(program.pc);
    }
    x.sp128ExecuteFrame();
    records.push(frameRecord(x, frame, scenario.scorpion));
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

for (const [name, seed, writable] of [["beta128-commands", 20261223, false], ["beta128-writes", 20261224, true]]) {
  if (!wanted(name)) continue;
  const cases = await betaCommands(seed, writable);
  writeFileSync(join(outDir, `${name}.json`), JSON.stringify({ core: coreCommit, writable, cases }) + "\n");
  console.log(`${name}: ${cases.length} cases`);
}
