import { readFileSync } from "node:fs";

import type { CbmRomId } from "@common/commodore/cbmRoms";
import { d64ToGcr, HALF_TRACKS, type GcrDisk } from "@emu/machines/commodore/D64File";
import { isTapProblem, readTap, TAP_PLATFORM_VIC20 } from "@emu/machines/commodore/TapFile";
import { placeVic20Cartridge, type Vic20CartImage } from "@emu/machines/commodore/vic20/Vic20CartFile";

import { readCbmRom } from "../commodore/roms";
import { buildTestRom, STORE_ROUTINE, type TestRomOptions } from "../commodore/testRom";
import { keysForChar, VIC20_KEYS, type Vic20Key } from "./keys";

/*
 * The VIC-20 test harness (`dev/plans/commodore/VIC20.md` §6): the real WASM core, driven only through its exports -
 * memory as the CPU sees it, the keyboard matrix, registers, the frame buffer. Read README.md.
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildVic20Wasm } = require("../../../dev/scripts/build-vic20-wasm.cjs");

/** The models (D-9.1): the VIC (`vic20Init`'s chip id) and the ROMs. The VIC-1001 is an NTSC machine with ROMs of its own */
export const VIC20_MODELS = {
  pal: { chip: 1, kernal: "vic20-kernal-901486-07", chargen: "vic20-chargen-901460-03" },
  ntsc: { chip: 0, kernal: "vic20-kernal-901486-06", chargen: "vic20-chargen-901460-03" },
  vic1001: { chip: 0, kernal: "vic1001-kernal-901486-02", chargen: "vic1001-chargen-901460-02" }
} as const satisfies Record<string, { chip: number; kernal: CbmRomId; chargen: CbmRomId }>;
export type Vic20Model = keyof typeof VIC20_MODELS;

/** The RAM expansion's blocks (`vic20-memory.c`, VIC20_RAM_*): OR them together */
export const VIC20_RAM = { none: 0, k3: 0x01, blk1: 0x02, blk2: 0x04, blk3: 0x08, blk5: 0x10 } as const;

/** What a 1K page reads (`vic20-memory.c`, VIC20_MAP_*) */
export const VIC20_MAP = { open: 0, ram: 1, chargen: 2, io: 3, color: 4, basic: 5, kernal: 6, cartridge: 7 } as const;

/** The KERNALs' key wait, the same in all three: found by running each to READY */
export const KERNAL_KEY_WAIT = { from: 0xe5e8, to: 0xe5ef };

const COLUMNS = 22;

export type RunLimit = { maxFrames?: number };

let compiled: WebAssembly.Module | undefined;

export class Vic20Session {
  readonly x: any;

  /**
   * @param model the VIC and the ROMs
   * @param ram the RAM expansion (`VIC20_RAM`)
   * @param kernal a KERNAL image in place of the model's (a test ROM)
   */
  constructor(
    readonly model: Vic20Model = "pal",
    readonly ramBlocks: number = VIC20_RAM.none,
    kernal?: Uint8Array
  ) {
    compiled ??= new WebAssembly.Module(readFileSync(buildVic20Wasm().output));
    this.x = new WebAssembly.Instance(compiled, {}).exports;
    const { chip, kernal: kernalId, chargen } = VIC20_MODELS[model];
    const memory = new Uint8Array(this.x.memory.buffer);
    memory.set(readCbmRom("vic20-basic-901486-01"), this.x.vic20BasicPtr());
    memory.set(kernal ?? readCbmRom(kernalId), this.x.vic20KernalPtr());
    memory.set(readCbmRom(chargen), this.x.vic20ChargenPtr());
    memory.set(readCbmRom("1541-dos-325302-01-901229-05"), this.x.vic20DriveRomPtr());
    this.x.vic20Init(chip, ramBlocks);
  }

  /** The RAM by CPU address, fitted or not (`peek` is the CPU's view) */
  get ram(): Uint8Array {
    return new Uint8Array(this.x.memory.buffer, this.x.vic20RamPtr(), 0x10000);
  }

  get colorRam(): Uint8Array {
    return new Uint8Array(this.x.memory.buffer, this.x.vic20ColorRamPtr(), 0x400);
  }

  get chargen(): Uint8Array {
    return new Uint8Array(this.x.memory.buffer, this.x.vic20ChargenPtr(), 0x1000);
  }

  get pc(): number {
    return this.x.vic20GetCpuPc(0);
  }

  get cycles(): number {
    return Number(this.x.vic20GetCpuCycles(0));
  }

  get registers() {
    const x = this.x;
    return {
      pc: x.vic20GetCpuPc(0),
      a: x.vic20GetCpuA(0),
      x: x.vic20GetCpuX(0),
      y: x.vic20GetCpuY(0),
      s: x.vic20GetCpuS(0),
      p: x.vic20GetCpuP(0)
    };
  }

  runFrames(n: number): this {
    for (let i = 0; i < n; i++) this.x.vic20ExecuteFrame();
    return this;
  }

  runCycles(n: number): this {
    this.x.vic20Run(n);
    return this;
  }

  step(n = 1): this {
    for (let i = 0; i < n; i++) this.x.vic20ExecuteInstruction();
    return this;
  }

  /** Runs whole frames until `predicate` holds at a frame end */
  runUntil(predicate: () => boolean, { maxFrames = 1000 }: RunLimit = {}, what = "the condition"): this {
    for (let i = 0; i < maxFrames; i++) {
      if (predicate()) return this;
      this.x.vic20ExecuteFrame();
    }
    if (predicate()) return this;
    throw new Error(`${what} did not happen in ${maxFrames} frames`);
  }

  /** The CPU's view of a byte, without side effects */
  peek(address: number): number {
    return this.x.vic20Peek(address);
  }

  peekWord(address: number): number {
    return this.peek(address) | (this.peek(address + 1) << 8);
  }

  /** Writes RAM directly */
  poke(address: number, values: number | number[] | Uint8Array): this {
    this.ram.set(typeof values === "number" ? [values] : values, address);
    return this;
  }

  /** A VIC register as it was written (`peek` reads it as the CPU does) */
  vic(register: number): number {
    return this.x.vic20GetVicRegister(register);
  }

  /** The screen editor's matrix: the KERNAL keeps its page in $0288 */
  get screenBase(): number {
    return this.ram[0x288] << 8;
  }

  /** The screen as text: 23 lines of 22 characters, screen codes mapped to ASCII */
  screenText(base = this.screenBase): string[] {
    const lines: string[] = [];
    for (let row = 0; row < 23; row++) {
      let line = "";
      for (let col = 0; col < COLUMNS; col++) {
        const code = this.ram[(base + row * COLUMNS + col) & 0xffff] & 0x7f;
        line += code < 0x20 ? String.fromCharCode(code + 0x40) : String.fromCharCode(code);
      }
      lines.push(line.trimEnd());
    }
    return lines;
  }

  /** The KERNAL waits for a key: the PC is in its key-wait loop and the keyboard buffer is empty */
  isWaitingForKey(): boolean {
    return this.pc >= KERNAL_KEY_WAIT.from && this.pc <= KERNAL_KEY_WAIT.to && this.peek(0xc6) === 0;
  }

  /** Runs the real ROMs to READY, waiting for a key. The RAM test is what takes the time: 145 frames with 24K, NTSC */
  bootToBasic(limit: RunLimit = { maxFrames: 300 }): this {
    return this.runUntil(() => this.isWaitingForKey() && this.screenText().includes("READY."), limit, "READY");
  }

  keyDown(...keys: Vic20Key[]): this {
    for (const key of keys) this.x.vic20SetKey(key.pb, key.pa, 1);
    return this;
  }

  keyUp(...keys: Vic20Key[]): this {
    for (const key of keys) this.x.vic20SetKey(key.pb, key.pa, 0);
    return this;
  }

  /** Holds `keys` for `hold` frames, then releases them for `gap` frames */
  pressKeys(keys: Vic20Key[], { hold = 3, gap = 3 }: { hold?: number; gap?: number } = {}): this {
    this.keyDown(...keys).runFrames(hold);
    return this.keyUp(...keys).runFrames(gap);
  }

  /** Types `text` through the keyboard matrix, as a person would */
  typeText(text: string, timing?: { hold?: number; gap?: number }): this {
    for (const char of text) this.pressKeys(keysForChar(char), timing);
    return this;
  }

  key(name: keyof typeof VIC20_KEYS): Vic20Key {
    return VIC20_KEYS[name];
  }

  setRestore(down: boolean): this {
    this.x.vic20SetRestore(down ? 1 : 0);
    return this;
  }

  reset(): this {
    this.x.vic20Reset();
    return this;
  }

  /** Pulls the light pen's line low, or lets it go: the VIC latches the beam's place in $9006/$9007 */
  setLightPen(low: boolean): this {
    this.x.vic20SetLightPen(low ? 1 : 0);
    return this;
  }

  /** Puts a program where its file says and types RUN; call it at READY. */
  autostartPrg(prg: Uint8Array): this {
    const load = prg[0] | (prg[1] << 8);
    const end = load + prg.length - 2;
    this.ram.set(prg.subarray(2), load);
    for (const pointer of [0x2d, 0x2f, 0x31, 0xae]) {
      this.ram[pointer] = end & 0xff;
      this.ram[pointer + 1] = end >> 8;
    }
    const run = [0x52, 0x55, 0x4e, 0x0d]; // --- PETSCII "RUN" and RETURN
    this.ram.set(run, 0x0277);
    this.ram[0xc6] = run.length;
    return this;
  }

  /** Puts a D64 image into drive 8: its GCR tracks uploaded into the core */
  mountD64(image: Uint8Array, writeProtected = false): this {
    const memory = () => new Uint8Array(this.x.memory.buffer);
    d64ToGcr(image).halfTracks.forEach((track, halfTrack) => {
      if (track) memory().set(track.bytes, this.x.vic20DiskTrackPtr(halfTrack));
      this.x.vic20DiskSetTrackBits(halfTrack, track ? track.bits : 0);
    });
    this.x.vic20DiskInsert(writeProtected ? 1 : 0);
    return this;
  }

  /** The disk in drive 8 as it is now, a write in progress included */
  readDisk(): GcrDisk {
    this.x.vic20DiskFlush();
    const halfTracks: GcrDisk["halfTracks"] = [];
    let tracks = 0;
    for (let halfTrack = 0; halfTrack < HALF_TRACKS; halfTrack++) {
      const bits = this.x.vic20DiskGetTrackBits(halfTrack);
      const at = this.x.vic20DiskTrackPtr(halfTrack);
      const bytes = () => new Uint8Array(this.x.memory.buffer, at, Math.ceil(bits / 8)).slice();
      halfTracks.push(bits ? { bytes: bytes(), bits } : undefined);
      if (bits && !(halfTrack & 1)) tracks = halfTrack / 2 + 1;
    }
    return { halfTracks, tracks };
  }

  /** Puts a `.tap` file into the Datasette and holds PLAY; its header (20 bytes) must be a VIC-20's */
  insertTap(file: Uint8Array): this {
    const tap = readTap(file, TAP_PLATFORM_VIC20);
    if (isTapProblem(tap)) throw new Error(`not a TAP the VIC-20 plays: ${tap}`);
    new Uint8Array(this.x.memory.buffer, this.x.vic20TapeDataPtr(), tap.data.length).set(tap.data);
    this.x.vic20TapeInsert(tap.data.length, tap.version);
    return this;
  }

  /** RECORD and PLAY on a blank tape */
  recordTape(): this {
    this.x.vic20TapeRecord();
    return this;
  }

  ejectTape(): this {
    this.x.vic20TapeEject();
    return this;
  }

  /** What was recorded: TAP v1 pulse data */
  recording(): Uint8Array {
    return new Uint8Array(this.x.memory.buffer, this.x.vic20TapeRecordingPtr(), this.x.vic20TapeGetRecordingLength()).slice();
  }

  get tape() {
    const x = this.x;
    return {
      mode: x.vic20TapeGetMode() as number,
      motor: x.vic20TapeGetMotor() !== 0,
      cycles: x.vic20TapeGetCycles() as number,
      ended: x.vic20TapeGetEnded() !== 0,
      revision: x.vic20TapeGetRecordingRevision() as number
    };
  }

  /** Puts a cartridge (`readVic20Cartridge`) into the expansion port; `reset` or the constructor's power-on starts it */
  insertCartridge(image: Vic20CartImage): this {
    const { blocks, rom } = placeVic20Cartridge(image);
    new Uint8Array(this.x.memory.buffer, this.x.vic20CartRomPtr(), rom.length).set(rom);
    this.x.vic20CartInsert(blocks);
    return this;
  }

  /** Power on again, with what is in the ports left there */
  powerOn(): this {
    this.x.vic20Init(VIC20_MODELS[this.model].chip, this.ramBlocks);
    return this;
  }

  /** Types a BASIC line and runs until the KERNAL waits for a key again; what drive 8 does takes thousands of frames */
  command(line: string, limit: RunLimit = { maxFrames: 6000 }): this {
    this.typeText(line + "\n");
    return this.runUntil(() => this.isWaitingForKey(), limit, `the end of ${line}`);
  }

  /** Runs until drive 8's motor has been off for a second: the DOS has finished */
  untilDriveIdle(maxFrames = 3000): this {
    for (let frame = 0, off = 0; frame < maxFrames && off < 60; frame += 10) {
      this.runFrames(10);
      off = this.x.vic20GetDriveVia2PortB() & 0x04 ? 0 : off + 10;
    }
    return this;
  }

  /** The frame buffer: one colour index per dot, every cycle of every line */
  frame(): { width: number; height: number; pixels: Uint8Array } {
    const width = this.x.vic20GetScreenWidth();
    const height = this.x.vic20GetScreenHeight();
    return { width, height, pixels: new Uint8Array(this.x.memory.buffer, this.x.vic20PixelsPtr(), width * height).slice() };
  }

  /** The beam: the line, and the cycle that ran last, from 0 */
  get raster(): { line: number; cycle: number } {
    return { line: this.x.vic20GetRasterLine(), cycle: this.x.vic20GetRasterCycle() };
  }

  /** Moves the CPU to `address`; call it at an instruction boundary (after `step`) */
  jump(address: number): this {
    this.x.vic20SetCpuPc(0, address);
    return this;
  }

  /**
   * Makes the test ROM's store routine (`storeRoutine`, at $E100) write in `cycle` of raster line `line`: steps to an
   * instruction boundary from which one of its entries (0-2 NOPs before the 4-cycle store) reaches that cycle, and
   * jumps there. Call it while the CPU idles in `JMP *`. Returns after the store's cycle.
   */
  storeIn(line: number, cycle: number): this {
    while (!(this.raster.line === line && this.raster.cycle === 0)) this.runCycles(1);
    for (;;) {
      this.step(1);
      const nops = (cycle - 4 - this.raster.cycle) / 2;
      if (this.raster.line === line && Number.isInteger(nops) && nops >= 0 && nops <= 2) {
        this.jump(STORE_ROUTINE + 2 - nops);
        break;
      }
      if (this.raster.line !== line || this.raster.cycle >= cycle) {
        throw new Error(`cannot reach cycle ${cycle} of line ${line}`);
      }
    }
    while (this.raster.cycle !== cycle) this.runCycles(1);
    return this;
  }
}

/** A VIC-20 with the real ROMs, powered on */
export function createVic20Session(model?: Vic20Model, ram?: number): Vic20Session {
  return new Vic20Session(model, ram);
}

/** A VIC-20 running Klive's test ROM (`../commodore/testRom.ts`) in place of the KERNAL */
export function createTestRomSession(
  program: number[],
  options?: TestRomOptions & { model?: Vic20Model; ram?: number }
): Vic20Session {
  return new Vic20Session(options?.model, options?.ram, buildTestRom(program, options));
}
