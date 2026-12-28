import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  MC_RC2014_FLOW,
  MC_RC2014_ROM_BANK,
  MC_RC2014_TERMINAL,
  MI_RC2014
} from "@common/machines/constants";
import type { MachineConfigSet, MachineModel } from "@common/machines/info-types";
import { encodePng } from "@common/imaging/png";
import { AssemblerOptions } from "@main/compiler-common/assembler-in-out";
import { Z80Assembler } from "@main/z80-compiler/z80-assembler";
import { Rc2014KeyCode } from "@emu/machines/rc2014/Rc2014KeyCode";
import { Rc2014WasmV2Machine } from "@emu/machines/rc2014/Rc2014WasmV2Machine";
import { RC2014_MODELS, rc2014HasUart } from "@emu/machines/rc2014/rc2014Profiles";

import { buildCoreOnce } from "../coreBuild";
import { Z80BoardTestSession } from "../z80board/boardSession";
import { buildRc2014Wasm, productionOutput } from "../../../dev/scripts/build-rc2014-wasm.cjs";

export const REPO_ROOT = join(__dirname, "../../..");

/** A Compact Flash card for a test: 512-byte sectors */
export type Rc2014CardImage = {
  sectors: number;
  /** Undefined is a sector that cannot be read */
  read(sector: number): Uint8Array | undefined;
  /** False is a sector that cannot be written */
  write(sector: number, data: Uint8Array): boolean;
};

/** A card in memory: `image` (blank without one), which is never written, and the sectors the machine wrote */
export function memoryCard(sectors: number, image?: Uint8Array): Rc2014CardImage & { written: Map<number, Uint8Array> } {
  const written = new Map<number, Uint8Array>();
  return {
    sectors,
    written,
    read: (sector) =>
      (written.get(sector) ?? image?.subarray(sector * 512, sector * 512 + 512) ?? new Uint8Array(512)).slice(),
    write: (sector, data) => (written.set(sector, data.slice()), true)
  };
}

/** The machine with its bundled ROM read from the repository */
class HarnessRc2014Machine extends Rc2014WasmV2Machine {
  constructor(
    model: MachineModel,
    config: MachineConfigSet,
    readonly cardImage?: Rc2014CardImage
  ) {
    super(MI_RC2014, model, config, undefined, {
      artifactName: "harness-rc2014.wasm",
      readArtifact: async () => readFileSync(productionOutput)
    });
  }

  protected override async loadCardInfo(): Promise<void> {
    this.card.setSectors(this.cardImage?.sectors ?? 0);
  }

  /** Reads a chosen ROM file; without it a test's file name reads nothing */
  readFile?: (path: string) => Uint8Array;

  protected override async loadRomFromFile(path: string): Promise<Uint8Array> {
    if (!this.readFile) throw new Error(`No file reader for ${path}`);
    return new Uint8Array(this.readFile(path));
  }

  protected override async loadRomFromResource(name: string): Promise<Uint8Array> {
    const file = `roms/${name}.rom`;
    return this.recordLoadedRom(file, new Uint8Array(readFileSync(join(REPO_ROOT, "src/public", file))));
  }
}

/** Where `out`, `in` and `idle` put their instructions: the top of the RAM, on every model */
const SCRATCH = 0xfff0;

export type Rc2014SessionOptions = {
  /** The model's id; the Classic II by default */
  model?: string;
  /** The ROM chip's content, or "scm", the shipped monitor; an empty socket by default */
  rom?: ArrayLike<number> | "scm";
  /** The jumpers: which 8K of the chip the window shows */
  bank?: number;
  /** "none": the board's own behaviour, a character that comes too early is lost */
  flow?: "paced" | "none";
  /** The terminal's rows; 24 by default */
  rows?: 24 | 30;
  config?: MachineConfigSet;
  /** The Compact Flash card; an empty slot by default */
  card?: Rc2014CardImage;
  /** Reads the ROM file the configuration names */
  readFile?: (path: string) => Uint8Array;
  /** The host's time in ms, for the clock module */
  now?: number;
};

/** Creates an RC2014 on the real WASM core, powered on. Builds the core once per test process. */
export async function createRc2014Session(options: Rc2014SessionOptions = {}): Promise<Rc2014TestSession> {
  buildCoreOnce(productionOutput, buildRc2014Wasm);
  const config: MachineConfigSet = { ...options.config };
  if (options.bank) config[MC_RC2014_ROM_BANK] = options.bank;
  if (options.flow) config[MC_RC2014_FLOW] = options.flow;
  if (options.rows) config[MC_RC2014_TERMINAL] = String(options.rows);
  const model = RC2014_MODELS.find((m) => m.modelId === (options.model ?? "classic2"));
  if (!model) throw new Error(`No RC2014 model '${options.model}'`);
  const machine = new HarnessRc2014Machine(model, config, options.card);
  machine.readFile = options.readFile;
  const { now } = options;
  if (now !== undefined) machine.clockNow = () => now;
  await machine.setup();
  const session = new Rc2014TestSession(machine);
  if (options.rom === "scm") return session;
  return options.rom ? session.bootRom(options.rom) : session.emptySocket();
}

/** Scripts one real RC2014 (the WASM core) from a vitest test. See README.md. */
export class Rc2014TestSession extends Z80BoardTestSession<Rc2014WasmV2Machine> {
  private received = "";

  protected override afterFrame(): void {
    this.serveCard();
  }

  /** One instruction at a time, and the card's requests between them, as the controller serves them */
  override step(n = 1): this {
    for (let i = 0; i < n; i++) {
      super.step(1);
      if (this.rc2014.CfGetHostRequest()) this.serveCard();
    }
    return this;
  }

  /** Answers what the card asked the host for, as the controller does from the image file */
  serveCard(): void {
    const image = (this.machine as HarnessRc2014Machine).cardImage;
    const { card } = this.machine;
    const command = card.sync();
    if (!command || card.serveOwn()) return;
    if (command.command === "rc2014-cf-info") card.answerInfo(image?.sectors ?? 0);
    else if (command.command === "rc2014-cf-read") card.answerRead(image?.read(command.sector));
    else card.answerWrite(!this.rc2014.CfGetProtected() && !!image?.write(command.sector, command.data));
  }

  get rc2014() {
    return this.machine.rc2014;
  }

  get tacts(): number {
    return this.rc2014.GetTacts() >>> 0;
  }

  // ==========================================================================================
  // Programs

  /** Puts a chip with these bytes into the ROM socket and switches the machine on */
  bootRom(bytes: ArrayLike<number>): this {
    this.machine.plugRom(Uint8Array.from(bytes));
    this.machine.hardReset();
    return this;
  }

  /** Takes the chip out and switches the machine on */
  emptySocket(): this {
    this.machine.plugRom(undefined);
    this.machine.hardReset();
    return this;
  }

  /** Waits for the Small Computer Monitor's prompt, alone on the cursor's line */
  waitForPrompt(maxFrames = 200): this {
    const atPrompt = () => {
      const cursor = this.rc2014.TerminalGetCursor();
      return (cursor & 0xff) === 1 && this.screenText()[cursor >> 8] === "*";
    };
    return this.runUntil(atPrompt, { maxFrames }, "the monitor's prompt");
  }

  /** Assembles Klive Z80 source for the ROM at 0000h and boots it */
  async bootSource(source: string): Promise<this> {
    return this.bootRom(await assembleRom(source));
  }

  // ==========================================================================================
  // One instruction of a program at the top of the RAM: the CPU's own bus cycles, without a ROM

  /** `OUT (port),A` with `value` in A */
  out(port: number, value: number): this {
    this.poke(SCRATCH, [0x3e, value, 0xd3, port]);
    this.machine.pc = SCRATCH;
    return this.step(2);
  }

  /** `IN A,(port)`; the value it reads */
  in(port: number): number {
    this.poke(SCRATCH, [0xdb, port]);
    this.machine.pc = SCRATCH;
    this.step(1);
    return this.rc2014.GetCpuAf() >> 8;
  }

  /** Lets at least this many T-states pass (`JR $`, 12 at a time) */
  idle(tacts: number): this {
    this.poke(SCRATCH, [0x18, 0xfe]);
    this.machine.pc = SCRATCH;
    return this.step(Math.ceil(tacts / 12));
  }

  // ==========================================================================================
  // The serial line

  /** Queues text or bytes for the machine; throws when the queue does not take them all */
  send(data: string | ArrayLike<number>): this {
    const bytes = typeof data === "string" ? Array.from(data, (c) => c.charCodeAt(0)) : Array.from(data);
    const sent = this.machine.serialSend(bytes);
    if (sent !== bytes.length) throw new Error(`The serial queue took ${sent} of ${bytes.length} bytes`);
    return this;
  }

  /**
   * The characters start on the line now, one after the other. `send` starts the first at some moment of the next 20 ms, as
   * a person's key does (`serial-host.c`). RTS holds the terminal while the bytes queue up, so the chip must be set already
   */
  sendNow(data: string | ArrayLike<number>, port = 0): this {
    if (rc2014HasUart(this.machine.profile.serial)) {
      const mcr = this.rc2014.UartGetRegister(port, 4);
      const bytes = typeof data === "string" ? Array.from(data, (c) => c.charCodeAt(0)) : data;
      this.uart(port, 4, mcr & ~0x02);
      if (this.machine.serialSend(bytes, port) !== bytes.length) throw new Error("The serial queue is full");
      return this.uart(port, 4, mcr);
    }
    if (this.machine.serialPorts) {
      const transmitter = this.rc2014.SioGetRegister(port, 5);
      this.sio(port, 5, transmitter & ~0x02);
      const bytes = typeof data === "string" ? Array.from(data, (c) => c.charCodeAt(0)) : data;
      if (this.machine.serialSend(bytes, port) !== bytes.length) throw new Error("The serial queue is full");
      return this.sio(port, 5, transmitter);
    }
    const control = this.rc2014.AciaGetControl();
    return this.out(0x80, (control & 0x9f) | 0x40).send(data).out(0x80, control);
  }

  /** The program writes a register of the SIO (channel 0 = A, 1 = B): the pointer, then the value */
  sio(channel: number, register: number, value: number): this {
    const port = 0x80 + 2 * channel;
    return register ? this.out(port, register).out(port, value) : this.out(port, value);
  }

  /** The program writes a register of a 16C550 (chip 0 at 80h, 1 at 88h) */
  uart(chip: number, register: number, value: number): this {
    return this.out(0x80 + 8 * chip + register, value);
  }

  uartRead(chip: number, register: number): number {
    return this.in(0x80 + 8 * chip + register);
  }

  /** Pages RAM into every window of a Zed but the second, which shows ROM page 1, so that `out` and `in` have their RAM */
  zedRam(): this {
    [0x20, 0x01, 0x22, 0x23].forEach((page, w) => this.rc2014.WritePort(0x78 + w, page));
    this.rc2014.WritePort(0x7c, 1);
    return this;
  }

  /** The program reads a register of the SIO */
  sioRead(channel: number, register: number): number {
    const port = 0x80 + 2 * channel;
    return register ? this.out(port, register).in(port) : this.in(port);
  }

  /** Everything the machine sent since the session began, as Latin-1 text */
  text(): string {
    for (const { value } of this.machine.serialReceive()) this.received += String.fromCharCode(value);
    return this.received;
  }

  /** Forgets the received text */
  clearText(): this {
    this.text();
    this.received = "";
    return this;
  }

  waitForText(wanted: string, maxFrames = 500): this {
    return this.runUntil(() => this.text().includes(wanted), { maxFrames }, `"${wanted}" on the serial line`);
  }

  // ==========================================================================================
  // The Digital I/O module

  /** The byte on the eight LEDs */
  get leds(): number {
    return this.rc2014.DigitalGetLeds();
  }

  /** Holds the buttons of a byte's bits, and lets the others go */
  buttons(value: number): this {
    for (let bit = 0; bit < 8; bit++) this.machine.setDigitalButton(bit, ((value >> bit) & 1) !== 0);
    return this;
  }

  // ==========================================================================================
  // The terminal

  /** The text on the screen, a string per row without the blanks at its end */
  screenText(): string[] {
    return this.machine.getTerminalText();
  }

  /** The user types: characters, as on the PC's keyboard */
  type(text: string): this {
    for (const c of text) this.machine.typeKey(c === "\n" ? { key: "Enter" } : { key: c });
    return this;
  }

  /** The picture as the user sees it, a PNG */
  screenshotPng(): Uint8Array {
    const m = this.machine;
    return encodePng(m.getPixelBuffer(), m.screenWidthInPixels, m.screenHeightInPixels);
  }

  // ==========================================================================================
  // The button

  pressReset(): this {
    this.machine.setKeyStatus(Rc2014KeyCode.Reset, true);
    this.machine.setKeyStatus(Rc2014KeyCode.Reset, false);
    return this;
  }
}

/** The bytes of a program that starts at 0000h; what it puts elsewhere is refused */
export async function assembleRom(source: string): Promise<Uint8Array> {
  const output = await new Z80Assembler().compile(source, new AssemblerOptions());
  if (output.errorCount) throw new Error(output.errors.map((e) => `${e.line}: ${e.message}`).join("\n"));
  const rom = new Uint8Array(0x2000).fill(0xff);
  for (const { startAddress, emittedCode } of output.segments) {
    if (startAddress + emittedCode.length > rom.length) throw new Error("The program does not fit the 8K ROM");
    rom.set(emittedCode, startAddress);
  }
  return rom;
}
