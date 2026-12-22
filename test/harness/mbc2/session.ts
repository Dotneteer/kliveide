import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  MC_MBC2_AUTOEXEC,
  MC_MBC2_BAUD,
  MC_MBC2_BOOT,
  MC_MBC2_CLOCK,
  MC_MBC2_DISK_SET,
  MC_MBC2_FLOW,
  MC_MBC2_GPIO,
  MC_MBC2_PRINTER,
  MC_MBC2_RTC,
  MC_MBC2_RX_BUFFER,
  MC_MBC2_TERMINAL,
  MI_MBC2
} from "@common/machines/constants";
import type { Mbc2BootMode } from "@common/mbc2/bootModes";
import type { MachineConfigSet } from "@common/machines/info-types";
import { encodePng } from "@common/imaging/png";
import { AssemblerOptions } from "@main/compiler-common/assembler-in-out";
import { Z80Assembler } from "@main/z80-compiler/z80-assembler";
import { MBC2_BOOT_FILE_MAX, MBC2_SECTOR_SIZE } from "@common/mbc2/cardFiles";
import { Mbc2CardRequest, withProgramDisk } from "@emu/machines/mbc2/Mbc2Card";
import { Mbc2MemoryCard } from "./memoryCard";
import { Mbc2KeyCode } from "@emu/machines/mbc2/Mbc2KeyCode";
import { Mbc2WasmV2Machine } from "@emu/machines/mbc2/Mbc2WasmV2Machine";
import { MBC2_MODELS } from "@emu/machines/mbc2/mbc2MachineInfo";

import { buildCoreOnce } from "../coreBuild";
import { Z80BoardTestSession } from "../z80board/boardSession";
import { buildMbc2Wasm, productionOutput } from "../../../dev/scripts/build-mbc2-wasm.cjs";

const NO_CARD = new Mbc2MemoryCard();
NO_CARD.present = false;

export const REPO_ROOT = join(__dirname, "../../..");

export type Mbc2SessionOptions = {
  /** The clock in Hz: 4000000 (the default) or 8000000 */
  clock?: number;
  baud?: number;
  /** "none": the board's own behaviour, a character that finds the buffer full is lost */
  flow?: "paced" | "none";
  /** The firmware's receive buffer: 128 (the default) or 64 */
  rxBuffer?: 64 | 128;
  autoExec?: boolean;
  /** What IOS starts without a program; none by default, so its menu appears */
  bootMode?: Mbc2BootMode;
  diskSet?: number;
  /** The clock module, at this local time at every RESET; not fitted by default */
  rtc?: Date;
  /** The port expander; not fitted by default */
  gpio?: boolean;
  /** The printer adapter, on a port expander; `machine.takePrinted()` gives what it printed */
  printer?: boolean;
  /** The SD card; none by default */
  card?: Mbc2MemoryCard;
  /** "uterm": 30 rows and no answers; a VT100 with 24 by default */
  terminal?: "vt100" | "uterm";
  config?: MachineConfigSet;
};

/** Creates a Z80-MBC2 on the real WASM core, powered on; IOS shows its menu unless `bootMode` says what to start. Builds the core once per test process. */
export async function createMbc2Session(options: Mbc2SessionOptions = {}): Promise<Mbc2TestSession> {
  buildCoreOnce(productionOutput, buildMbc2Wasm);
  const config: MachineConfigSet = { ...options.config };
  if (options.clock) config[MC_MBC2_CLOCK] = options.clock;
  if (options.baud) config[MC_MBC2_BAUD] = options.baud;
  if (options.flow) config[MC_MBC2_FLOW] = options.flow;
  if (options.rxBuffer) config[MC_MBC2_RX_BUFFER] = options.rxBuffer;
  if (options.autoExec) config[MC_MBC2_AUTOEXEC] = true;
  if (options.bootMode) config[MC_MBC2_BOOT] = options.bootMode;
  if (options.diskSet) config[MC_MBC2_DISK_SET] = options.diskSet;
  config[MC_MBC2_RTC] = options.rtc !== undefined;
  if (options.gpio || options.printer) config[MC_MBC2_GPIO] = true;
  if (options.printer) config[MC_MBC2_PRINTER] = true;
  if (options.terminal) config[MC_MBC2_TERMINAL] = options.terminal;
  const machine = new Mbc2WasmV2Machine(MI_MBC2, MBC2_MODELS[0], config, undefined, {
    artifactName: "harness-mbc2.wasm",
    readArtifact: async () => readFileSync(productionOutput)
  });
  if (options.rtc) machine.clockNow = () => options.rtc!.getTime();
  await machine.setup();
  return new Mbc2TestSession(machine, options.card);
}

/** Scripts one real Z80-MBC2 (the WASM core) from a vitest test. See README.md. */
export class Mbc2TestSession extends Z80BoardTestSession<Mbc2WasmV2Machine> {
  private received = "";

  constructor(
    machine: Mbc2WasmV2Machine,
    /** The SD card, or undefined for an empty slot */
    public card?: Mbc2MemoryCard
  ) {
    super(machine);
  }

  // ==========================================================================================
  // The SD card, answered as `Mbc2Card` answers from the host's folder, but at once

  protected override afterFrame(): void {
    this.serveCard();
  }

  /** Executes `n` instructions; a request for the card is answered before the next one */
  override step(n = 1): this {
    for (let i = 0; i < n; i++) {
      this.serveCard();
      this.core.ExecuteInstruction();
    }
    this.serveCard();
    return this;
  }

  serveCard(): void {
    const command = this.machine.card.sync();
    if (!command) return;
    // --- The memory card and Klive's own disk both answer at once
    const card = withProgramDisk(this.card ?? NO_CARD, this.machine.card.programDisk) as unknown as Mbc2MemoryCard;
    const core = this.mbc2;
    const fill = (at: number, data: Uint8Array) =>
      new Uint8Array(this.machine.wasmV2Runtime!.memoryBuffer).set(data, at);
    switch (command.request) {
      case Mbc2CardRequest.Mount:
        core.HostAnswer(card.mount(), 0);
        break;
      case Mbc2CardRequest.Open: {
        const { error, size } = card.open(command.file);
        core.HostAnswer(error, size);
        break;
      }
      case Mbc2CardRequest.Boot: {
        const { error } = card.open(command.file);
        const program = error ? { error, data: new Uint8Array(0) } : card.read(command.file, 0, MBC2_BOOT_FILE_MAX);
        fill(core.BootImagePtr(), program.data);
        core.HostAnswer(program.error, program.data.length);
        break;
      }
      case Mbc2CardRequest.Read: {
        const { error, data } = card.read(command.file, command.sector * MBC2_SECTOR_SIZE, MBC2_SECTOR_SIZE);
        fill(core.SectorBufferPtr(), data);
        core.HostAnswer(error, data.length);
        break;
      }
      case Mbc2CardRequest.Write:
        core.HostAnswer(card.writeSector(command.file, command.sector, command.data!), 0);
        break;
    }
    this.machine.card.sync();
  }

  get mbc2() {
    return this.machine.mbc2;
  }

  // ==========================================================================================
  // Programs

  /** IOS boots this program: a RESET with the bytes at `origin`, started at `entry` (`origin` by default) */
  boot(bytes: ArrayLike<number>, origin = 0, entry = origin): this {
    this.machine.setBootProgram([{ startAddress: origin, emittedCode: Array.from(bytes) }], entry);
    this.machine.reset();
    return this.step(); // IOS releases the Z80, before its first instruction
  }

  /** Assembles Klive Z80 source and boots it, from its `Start` symbol, or its first byte */
  async bootSource(source: string): Promise<this> {
    const output = await new Z80Assembler().compile(source, new AssemblerOptions());
    if (output.errorCount) throw new Error(output.errors.map((e) => `${e.line}: ${e.message}`).join("\n"));
    const segments = output.segments
      .filter((s) => s.emittedCode.length > 0)
      .map((s) => ({ startAddress: s.startAddress, emittedCode: s.emittedCode }));
    const start = output.getSymbol("Start")?.value?.value as number | undefined;
    this.machine.setBootProgram(segments, start ?? segments[0].startAddress);
    this.machine.reset();
    return this.step(); // IOS releases the Z80, before its first instruction
  }

  /** IOS holds the Z80 in reset: its menu, or a message, waits for a key */
  get held(): boolean {
    return this.mbc2.GetCpuHeld() !== 0;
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
  // The terminal

  /** The text on the screen, a string per row without the blanks at its end */
  screenText(): string[] {
    return this.machine.getTerminalText();
  }

  /** The cursor, 1-based as the terminal's sequences count, and whether the next character wraps */
  cursor(): { row: number; column: number; wrapPending: boolean } {
    const c = this.mbc2.TerminalGetCursor();
    return { row: ((c >> 8) & 0xff) + 1, column: (c & 0xff) + 1, wrapPending: (c & 0x10000) !== 0 };
  }

  /** The attribute byte of a cell, 1-based: 1 bold, 2 underline, 4 blink, 8 inverse */
  attribute(row: number, column: number): number {
    const runtime = this.machine.wasmV2Runtime!;
    return new Uint8Array(runtime.memoryBuffer)[this.mbc2.TerminalAttrPtr() + (row - 1) * 80 + column - 1];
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
  // The buttons

  userKey(down: boolean): this {
    this.machine.setKeyStatus(Mbc2KeyCode.User, down);
    return this;
  }

  pressReset(): this {
    this.machine.setKeyStatus(Mbc2KeyCode.Reset, true);
    this.machine.setKeyStatus(Mbc2KeyCode.Reset, false);
    return this;
  }
}
