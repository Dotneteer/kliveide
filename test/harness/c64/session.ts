import { isCrtProblem, placeCartridge, type CrtImage } from "@emu/machines/commodore/CrtFile";
import { readFileSync } from "node:fs";

import { d64ToGcr, HALF_TRACKS, type GcrDisk } from "../../../src/emu/machines/commodore/D64File";
import { readCbmRom } from "../commodore/roms";
import { C64_KEYS, keysForChar, type C64Key } from "./keys";
import { buildTestRom, STORE_ROUTINE, type TestRomOptions } from "../commodore/testRom";

/*
 * The C64 test harness (`dev/plans/commodore/C64.md` §9): the real WASM core, driven only through its
 * exports - memory as the CPU sees it, the keyboard matrix, registers, the frame buffer. Read README.md.
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildC64Wasm } = require("../../../dev/scripts/build-c64-wasm.cjs");

/** The KERNAL 901227-03's key wait (`LDA $C6` ... `BEQ`), found by running the ROM to READY */
export const KERNAL_KEY_WAIT = { from: 0xe5cd, to: 0xe5d4 };

export type RunLimit = { maxFrames?: number };

let compiled: WebAssembly.Module | undefined;

export class C64Session {
  readonly x: any;

  /**
   * @param kernal the KERNAL image (the bundled 901227-03 by default, or a test ROM)
   * @param chip the VIC-II (`c64Init`'s ids, `VIC2_CHIPS`): it sets the timing, the clock and the revision
   * @param core another build of the core (the fast paths' reference, `fast-paths.test.ts`)
   */
  constructor(kernal?: Uint8Array, private readonly chip: number = VIC2_CHIPS["6569"], core?: WebAssembly.Module) {
    compiled ??= new WebAssembly.Module(readFileSync(buildC64Wasm().output));
    this.x = new WebAssembly.Instance(core ?? compiled, {}).exports;
    const memory = this.bytes();
    memory.set(readCbmRom("c64-basic-901226-01"), this.x.c64BasicPtr());
    memory.set(kernal ?? readCbmRom("c64-kernal-901227-03"), this.x.c64KernalPtr());
    memory.set(readCbmRom("c64-chargen-901225-01"), this.x.c64ChargenPtr());
    // --- Drive 8's DOS (DRIVE_1541.md, step 6c)
    memory.set(readCbmRom("1541-dos-325302-01-901229-05"), this.x.c64DriveRomPtr());
    this.x.c64Init(chip);
  }

  private bytes(): Uint8Array {
    return new Uint8Array(this.x.memory.buffer);
  }

  /** The 64K of RAM (not the CPU's view: ROM and I/O do not hide it) */
  get ram(): Uint8Array {
    return new Uint8Array(this.x.memory.buffer, this.x.c64RamPtr(), 0x10000);
  }

  get colorRam(): Uint8Array {
    return new Uint8Array(this.x.memory.buffer, this.x.c64ColorRamPtr(), 0x400);
  }

  get pc(): number {
    return this.x.c64GetCpuPc();
  }

  get cycles(): number {
    return Number(this.x.c64GetCpuCycles());
  }

  get registers() {
    const x = this.x;
    return { pc: x.c64GetCpuPc(), a: x.c64GetCpuA(), x: x.c64GetCpuX(), y: x.c64GetCpuY(), s: x.c64GetCpuS(), p: x.c64GetCpuP() };
  }

  runFrames(n: number): this {
    for (let i = 0; i < n; i++) this.x.c64ExecuteFrame();
    return this;
  }

  runCycles(n: number): this {
    this.x.c64Run(n);
    return this;
  }

  step(n = 1): this {
    for (let i = 0; i < n; i++) this.x.c64ExecuteInstruction();
    return this;
  }

  /** Runs whole frames until `predicate` holds at a frame end */
  runUntil(predicate: () => boolean, { maxFrames = 1000 }: RunLimit = {}, what = "the condition"): this {
    for (let i = 0; i < maxFrames; i++) {
      if (predicate()) return this;
      this.x.c64ExecuteFrame();
    }
    if (predicate()) return this;
    throw new Error(`${what} did not happen in ${maxFrames} frames`);
  }

  /** Runs instruction by instruction until the PC is `address` */
  runTo(address: number, { maxFrames = 500 }: RunLimit = {}): this {
    const limit = this.cycles + maxFrames * this.x.c64GetFrameCycles();
    while (this.pc !== address) {
      if (this.cycles > limit) throw new Error(`PC $${address.toString(16)} not reached in ${maxFrames} frames`);
      this.x.c64ExecuteInstruction();
    }
    return this;
  }

  /** The CPU's view of a byte, without side effects */
  peek(address: number): number {
    return this.x.c64Peek(address);
  }

  peekWord(address: number): number {
    return this.peek(address) | (this.peek(address + 1) << 8);
  }

  /** Writes RAM directly */
  poke(address: number, values: number | number[] | Uint8Array): this {
    const list = typeof values === "number" ? [values] : values;
    this.ram.set(list, address);
    return this;
  }

  /** The screen as text: `rows` lines from the matrix at `base`, screen codes mapped to ASCII */
  screenText(rows = 25, base = 0x0400): string[] {
    const lines: string[] = [];
    for (let row = 0; row < rows; row++) {
      let line = "";
      for (let col = 0; col < 40; col++) {
        const code = this.ram[base + row * 40 + col] & 0x7f;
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

  /** Boots the real ROMs to READY, waiting for a key */
  bootToBasic(limit: RunLimit = { maxFrames: 300 }): this {
    return this.runUntil(() => this.isWaitingForKey() && this.screenText().includes("READY."), limit, "READY");
  }

  keyDown(...keys: C64Key[]): this {
    for (const key of keys) this.x.c64SetKey(key.pa, key.pb, 1);
    return this;
  }

  keyUp(...keys: C64Key[]): this {
    for (const key of keys) this.x.c64SetKey(key.pa, key.pb, 0);
    return this;
  }

  /** Holds `keys` for `hold` frames, then releases them for `gap` frames */
  pressKeys(keys: C64Key[], { hold = 3, gap = 3 }: { hold?: number; gap?: number } = {}): this {
    this.keyDown(...keys).runFrames(hold);
    return this.keyUp(...keys).runFrames(gap);
  }

  /** Types `text` through the keyboard matrix, as a person would */
  typeText(text: string, timing?: { hold?: number; gap?: number }): this {
    for (const char of text) this.pressKeys(keysForChar(char), timing);
    return this;
  }

  /** RUN/STOP, RESTORE and the other named keys */
  key(name: keyof typeof C64_KEYS): C64Key {
    return C64_KEYS[name];
  }

  /**
   * Holds exactly these switches of the joystick in control port `port` (1 or 2): bit 0 up, 1 down, 2 left,
   * 3 right, 4 fire (CIA1's bit order; `C64_JOY`)
   */
  joystick(port: 1 | 2, bits: number): this {
    this.x.c64SetJoystick(port, bits);
    return this;
  }

  setRestore(down: boolean): this {
    this.x.c64SetRestore(down ? 1 : 0);
    return this;
  }

  /** The frame buffer: one colour index per pixel, `width` x `height` (every cycle of every line) */
  frame(): { width: number; height: number; pixels: Uint8Array } {
    const width = this.x.c64GetScreenWidth();
    const height = this.x.c64GetScreenHeight();
    return { width, height, pixels: new Uint8Array(this.x.memory.buffer, this.x.c64PixelsPtr(), width * height).slice() };
  }

  get raster(): { line: number; cycle: number } {
    return { line: this.x.c64GetRasterLine(), cycle: this.x.c64GetRasterCycle() };
  }

  /**
   * The frame-buffer pixel at X (the VIC's X coordinate, as the border comparators and sprite X use it) on
   * raster line `line`. PAL only: cycle 1 (X $194) outputs X $18C-$193, 12 pixels behind (`vic2.c`,
   * VIC2_PIXEL_DELAY), and X wraps at $1F8 (VIC-II §2.8).
   */
  pixelAt(x: number, line: number, frame = this.frame()): number {
    const column = x >= 0x18c ? x - 0x18c : x + (0x1f8 - 0x18c);
    return frame.pixels[line * frame.width + column];
  }

  /** Sprite `n`'s state in the VIC-II (VIC-II §4.1) */
  sprite(n: number): { dma: boolean; display: boolean; mc: number; mcbase: number; expFlop: boolean } {
    const x = this.x;
    return {
      dma: (x.c64GetSpriteDma() & (1 << n)) !== 0,
      display: (x.c64GetSpriteDisplay() & (1 << n)) !== 0,
      mc: x.c64GetSpriteMc(n),
      mcbase: x.c64GetSpriteMcbase(n),
      expFlop: x.c64GetSpriteExpFlop(n) !== 0
    };
  }

  /** Moves the CPU to `address`; call it at an instruction boundary (after `step`) */
  jump(address: number): this {
    this.x.c64SetCpuPc(0, address);
    return this;
  }

  /**
   * Makes the test ROM's store routine (`storeRoutine`, at $E100) write in phi2 of `cycle` of raster line
   * `line`: waits for the line, steps to an instruction boundary from which one of its entries (0-2 NOPs
   * before the 4-cycle store) reaches that cycle, and jumps there. Call it while the CPU idles in `JMP *`
   * (3-cycle boundaries) and the line has no BA before `cycle`. Returns after the store's cycle.
   */
  storeIn(line: number, cycle: number): this {
    while (!(this.raster.line === line && this.raster.cycle === 2)) this.runCycles(1);
    for (;;) {
      this.step(1);
      const next = this.raster.cycle;
      const nops = (cycle - 3 - next) / 2;
      if (this.raster.line === line && Number.isInteger(nops) && nops >= 0 && nops <= 2) {
        this.jump(STORE_ROUTINE + 2 - nops);
        break;
      }
      if (this.raster.line !== line || next > cycle) throw new Error(`cannot reach cycle ${cycle} of line ${line}`);
    }
    while (!(this.raster.line === line && this.raster.cycle === cycle + 1)) this.runCycles(1);
    return this;
  }

  /** The 8 pixels cycle `cycle` of raster line `line` rendered in the current frame buffer */
  cyclePixels(line: number, cycle: number, frame = this.frame()): number[] {
    const at = line * frame.width + (cycle - 1) * 8;
    return [...frame.pixels.slice(at, at + 8)];
  }

  /**
   * Autostarts a PRG as VICE's inject mode does: at the READY prompt, the file goes into RAM at its load
   * address, BASIC's pointers ($2D-$32: variables, arrays, end of storage) move to its end, and "RUN" with
   * RETURN goes into the keyboard buffer ($0277, count $C6). Call it after `bootToBasic`.
   */
  /** Puts a D64 image into drive 8 (DRIVE_1541.md step 6d): its GCR tracks uploaded into the core */
  mountD64(image: Uint8Array, writeProtected = false): this {
    return this.mountDisk(d64ToGcr(image), writeProtected);
  }

  /** Puts GCR tracks (a D64's, `blankDisk()`) into drive 8 */
  mountDisk(disk: GcrDisk, writeProtected = false): this {
    disk.halfTracks.forEach((track, halfTrack) => {
      if (track) this.bytes().set(track.bytes, this.x.c64DiskTrackPtr(halfTrack));
      this.x.c64DiskSetTrackBits(halfTrack, track ? track.bits : 0);
    });
    this.x.c64DiskInsert(writeProtected ? 1 : 0);
    return this;
  }

  /** The disk in drive 8 as it is now, a write in progress included (step 6e): its tracks, and which were written */
  readDisk(): GcrDisk & { dirty: boolean[] } {
    this.x.c64DiskFlush();
    const halfTracks: GcrDisk["halfTracks"] = [];
    const dirty: boolean[] = [];
    let tracks = 0;
    for (let halfTrack = 0; halfTrack < HALF_TRACKS; halfTrack++) {
      const bits = this.x.c64DiskGetTrackBits(halfTrack);
      const pointer = this.x.c64DiskTrackPtr(halfTrack);
      halfTracks.push(bits ? { bytes: this.bytes().slice(pointer, pointer + Math.ceil(bits / 8)), bits } : undefined);
      dirty.push(this.x.c64DiskIsDirty(halfTrack) !== 0);
      if (bits && !(halfTrack & 1)) tracks = halfTrack / 2 + 1;
    }
    return { halfTracks, tracks, dirty };
  }

  /**
   * Puts a tape into the Datasette with PLAY held (IDE_INTEGRATION.md step 7m): a `.tap` file's pulse data, its
   * version from the header
   */
  insertTap(tap: Uint8Array): this {
    const version = tap[12];
    const data = tap.subarray(20, 20 + (tap[16] | (tap[17] << 8) | (tap[18] << 16) | (tap[19] << 24)));
    this.bytes().set(data, this.x.c64TapeDataPtr());
    this.x.c64TapeInsert(data.length, version);
    return this;
  }

  /** RECORD & PLAY held on a blank tape: a new recording */
  recordTape(): this {
    this.x.c64TapeRecord();
    return this;
  }

  ejectTape(): this {
    this.x.c64TapeEject();
    return this;
  }

  /** The deck: its mode (0 empty, 1 PLAY, 2 RECORD), the motor, the counter in cycles, the recording's revision */
  get tape(): { mode: number; motor: boolean; cycles: number; ended: boolean; revision: number } {
    const x = this.x;
    return {
      mode: x.c64TapeGetMode(),
      motor: x.c64TapeGetMotor() !== 0,
      cycles: x.c64TapeGetCycles() >>> 0,
      ended: x.c64TapeGetEnded() !== 0,
      revision: x.c64TapeGetRecordingRevision()
    };
  }

  /**
   * A cartridge in the port (`CrtFile.ts`: its chips laid out as the core reads them), and the machine power-cycled,
   * as the IDE does (D-7.17)
   * @throws when the cartridge is not one the core runs or does not fit
   */
  insertCart(image: CrtImage): this {
    const placed = placeCartridge(image, this.x.c64CartGetRomLBanks(), this.x.c64CartGetRomHBanks());
    if (isCrtProblem(placed)) throw new Error(`The cartridge cannot go in: ${placed.problem}`);
    this.bytes().set(placed.romL, this.x.c64CartRomLPtr());
    this.bytes().set(placed.romH, this.x.c64CartRomHPtr());
    this.x.c64CartInsert(placed.coreType, placed.exrom, placed.game, placed.banks);
    this.x.c64Init(this.chip);
    return this;
  }

  /** A bank of the cartridge's ROML or ROMH, as the core holds it */
  flash(bank: number, high: boolean): Uint8Array {
    const from = (high ? this.x.c64CartRomHPtr() : this.x.c64CartRomLPtr()) + bank * 0x2000;
    return this.bytes().subarray(from, from + 0x2000);
  }

  /** The port empty, the machine power-cycled */
  removeCart(): this {
    this.x.c64CartRemove();
    this.x.c64Init(this.chip);
    return this;
  }

  /** The RESET line (the cartridge's registers clear with it) */
  reset(): this {
    this.x.c64Reset();
    return this;
  }

  /** The cartridge: its type (`c64-cart.c`), bank and control registers, and the lines the PLA sees (1 = high) */
  get cart(): { type: number; bank: number; control: number; game: number; exrom: number } {
    const lines = this.x.c64CartGetLines();
    return {
      type: this.x.c64CartGetType(),
      bank: this.x.c64CartGetBank(),
      control: this.x.c64CartGetControl(),
      game: lines & 1,
      exrom: (lines >> 1) & 1
    };
  }

  /** The recording's pulse data (TAP v1) */
  recording(): Uint8Array {
    const pointer = this.x.c64TapeRecordingPtr();
    return this.bytes().slice(pointer, pointer + this.x.c64TapeGetRecordingLength());
  }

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

  /**
   * The X of the frame buffer's columns: column c shows the pixel at VIC X `columnX()[c]`; a cycle starting
   * at X outputs X - 8 .. X - 1 (`vic2.c`, VIC2_PIXEL_DELAY; VIC-II §2.8)
   */
  columnX(): number[] {
    const columns: number[] = [];
    const wrap = this.x.c64GetXWrap();
    const cycles = this.x.c64GetScreenWidth() / 8;
    for (let cycle = 1; cycle <= cycles; cycle++) {
      for (let k = 0; k < 8; k++) columns.push((this.x.c64GetCycleX(cycle) + wrap - 8 + k) % wrap);
    }
    return columns;
  }

  /** The VIC's line buffer: the c-accesses' character (bits 0-7) and colour (bits 8-11) */
  matrix(i: number): number {
    return this.x.c64GetVicMatrix(i);
  }
}

/** A C64 with the real ROMs, powered on */
export function createC64Session(chip?: number, core?: WebAssembly.Module): C64Session {
  return new C64Session(undefined, chip, core);
}

/** A C64 running Klive's test ROM (`../commodore/testRom.ts`) in place of the KERNAL */
export function createTestRomSession(program: number[], options?: TestRomOptions & { chip?: number; core?: WebAssembly.Module }): C64Session {
  return new C64Session(buildTestRom(program, options), options?.chip, options?.core);
}

/** A joystick's switches as `joystick()` takes them (CIA1's bit order) */
export const C64_JOY = { up: 0x01, down: 0x02, left: 0x04, right: 0x08, fire: 0x10 } as const;

/** The VIC-II revisions, by `c64Init`'s ids (`vic2.c`) */
export const VIC2_CHIPS = {
  "6569": 0,
  "6567R8": 1,
  "6567R56A": 2,
  "8565": 3,
  "8562": 4,
  "6569R1": 5,
  "6572": 6
} as const;
