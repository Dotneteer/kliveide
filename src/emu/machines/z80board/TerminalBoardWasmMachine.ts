import type { TypedKey } from "@common/input/typedKey";
import type { SerialByte } from "@common/serial/serialTypes";
import type { Z80BoardCore } from "./z80BoardWasmLoader";

import { Z80BoardWasmMachine } from "./Z80BoardWasmMachine";
import { bytesOfPastedText, bytesOfTypedKey } from "./terminalTyping";
import {
  TERMINAL_CELL_HEIGHT,
  TERMINAL_COLORS,
  TERMINAL_COLUMNS,
  TERMINAL_PAPER,
  TERMINAL_ROWS,
  TERMINAL_SCREEN_WIDTH,
  type TerminalColor
} from "./terminalScreen";

/** The exports of a core with the terminal (`vt-terminal.c`) and the host's half of a serial line (`serial-host.c`) */
export const TERMINAL_BOARD_FUNCTIONS = [
  "SerialSetPaced",
  "SerialRxWrite",
  "SerialRxClear",
  "SerialRxPending",
  "SerialGetRxLost",
  "SerialTxRead",
  "TerminalConfigure",
  "TerminalSetColours",
  "TerminalRender",
  "TerminalPixelsPtr",
  "TerminalGlyphPtr",
  "TerminalAttrPtr",
  "TerminalGetRows",
  "TerminalGetCursor",
  "TerminalGetModes",
  "TerminalGetBells",
  "TerminalGetUnknown"
] as const;

export type TerminalBoardFunction = (typeof TERMINAL_BOARD_FUNCTIONS)[number];

/** The core's functions for the host's end of one serial line (`serial-host.c`) */
export type SerialLine = {
  /** The next byte the machine sent, or FFFFFFFFh */
  read(): number;
  /** Queues a byte for the machine; 0 when the queue is full */
  write(value: number): number;
  pending(): number;
  clear(): number | void;
};

/**
 * A Z80 board whose screen is the serial terminal in its core, and whose keyboard sends characters: the Z80-MBC2 and the
 * RC2014. This class is the picture, the keyboard and the host's half of the serial line; the board says which settings
 * the terminal has.
 */
export abstract class TerminalBoardWasmMachine extends Z80BoardWasmMachine {
  /** What the tube glows in; an unknown one is green */
  protected abstract get terminalColor(): TerminalColor | undefined;
  /** Backspace sends DEL (7Fh) instead of BS (08h) */
  protected abstract get backspaceDeletes(): boolean;
  /** The line's speed */
  abstract getSerialBaud(): number;

  private get terminalCore(): Z80BoardCore<TerminalBoardFunction> {
    return this.requireWasmV2Runtime().core as Z80BoardCore<TerminalBoardFunction>;
  }

  // ==========================================================================================
  // The picture

  get terminalRows(): number {
    return TERMINAL_ROWS;
  }

  protected pushTerminalColor(): void {
    const colors = TERMINAL_COLORS[this.terminalColor as TerminalColor] ?? TERMINAL_COLORS.green;
    this.terminalCore.TerminalSetColours(colors.normal, colors.bold, TERMINAL_PAPER);
  }

  get screenWidthInPixels(): number {
    return TERMINAL_SCREEN_WIDTH;
  }

  get screenHeightInPixels(): number {
    return this.terminalRows * TERMINAL_CELL_HEIGHT;
  }

  /** The text goes to the screen's edge: the glass around it is dark */
  getScreenSurroundColor(): number {
    return TERMINAL_PAPER;
  }

  /** The terminal as it is now, drawn on request: a state restored or a step back shows at once */
  getPixelBuffer(): Uint32Array {
    const size = this.screenWidthInPixels * this.screenHeightInPixels;
    const runtime = this.wasmV2Runtime;
    if (!runtime) return new Uint32Array(size).fill(TERMINAL_PAPER);
    const core = this.terminalCore;
    core.TerminalRender();
    return new Uint32Array(runtime.memoryBuffer, core.TerminalPixelsPtr(), size);
  }

  /** The picture is always the terminal's present one: there is no beam to be ahead of */
  renderInstantScreen(_savedPixelBuffer?: Uint32Array): Uint32Array {
    return this.getPixelBuffer();
  }

  /** The text on the screen, a string per row without the blanks at its end; line drawing and symbols show as `?` */
  getTerminalText(): string[] {
    const runtime = this.requireWasmV2Runtime();
    const rows = this.terminalRows;
    const cells = new Uint8Array(runtime.memoryBuffer, this.terminalCore.TerminalGlyphPtr(), rows * TERMINAL_COLUMNS);
    return Array.from({ length: rows }, (_, row) =>
      Array.from(cells.subarray(row * TERMINAL_COLUMNS, (row + 1) * TERMINAL_COLUMNS), (g) =>
        g < 0x20 ? "?" : String.fromCharCode(g)
      )
        .join("")
        .trimEnd()
    );
  }

  // ==========================================================================================
  // The keyboard

  /** The terminal's keyboard sends what the user typed */
  readonly keyboardMode = "characters";

  typeKey(key: TypedKey): boolean {
    if (!this.wasmV2Runtime) return false;
    const bytes = bytesOfTypedKey(key, this.terminalCore.TerminalGetModes(), this.backspaceDeletes);
    if (!bytes) return false;
    this.serialSend(bytes);
    return true;
  }

  pasteText(text: string): boolean {
    const bytes = bytesOfPastedText(text);
    return this.serialSend(bytes) === bytes.length;
  }

  /** Types a line on the terminal, for a flow (`TypeText`) */
  typeText(text: string): void {
    this.pasteText(text);
  }

  // ==========================================================================================
  // The serial line, as the Serial Terminal's API has it

  /** The line the cursor is on, up to it */
  protected get cursorLine(): string {
    const cursor = this.terminalCore.TerminalGetCursor();
    const column = cursor & 0xff;
    return (this.getTerminalText()[(cursor >> 8) & 0xff] ?? "").padEnd(column).slice(0, column);
  }

  /** The host's end of a serial line. A board with one line has the terminal's; `port` counts up from 0 */
  protected serialLine(_port: number): SerialLine {
    const core = this.terminalCore;
    return {
      read: core.SerialTxRead,
      write: core.SerialRxWrite,
      pending: core.SerialRxPending,
      clear: core.SerialRxClear
    };
  }

  /** The bytes the machine sent since the last call */
  serialReceive(port = 0): SerialByte[] {
    if (!this.wasmV2Runtime) return [];
    const { read } = this.serialLine(port);
    const out: SerialByte[] = [];
    for (let v = read() >>> 0; v !== 0xffffffff; v = read() >>> 0) out.push({ value: v });
    return out;
  }

  /** Queues bytes for the machine; returns how many the queue took */
  serialSend(bytes: ArrayLike<number>, port = 0): number {
    if (!this.wasmV2Runtime) return 0;
    const { write } = this.serialLine(port);
    let sent = 0;
    while (sent < bytes.length && write(bytes[sent] & 0xff)) sent++;
    return sent;
  }

  /** Bytes queued that the machine has not received yet */
  serialPending(port = 0): number {
    return this.wasmV2Runtime ? this.serialLine(port).pending() : 0;
  }

  serialClear(port = 0): void {
    if (this.wasmV2Runtime) this.serialLine(port).clear();
  }
}
