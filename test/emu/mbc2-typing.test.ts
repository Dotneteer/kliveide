import { describe, expect, it } from "vitest";

import {
  bytesOfPastedText,
  bytesOfTypedKey,
  VT_MODE_CURSOR_KEYS,
  VT_MODE_NEWLINE
} from "@emu/machines/z80board/terminalTyping";

/** What the Z80-MBC2's terminal keyboard sends (`dev/plans/Z80_MBC2_PLAN.md` §3.2) */
const text = (bytes: number[] | undefined) => bytes && String.fromCharCode(...bytes);

describe("the Z80-MBC2's keyboard", () => {
  it("sends the character, whatever key made it", () => {
    for (const key of ["a", "A", "z", "@", "{", "~", " "]) expect(text(bytesOfTypedKey({ key }))).toBe(key);
    // --- `[` is AltGr+F on a Hungarian keyboard: Ctrl+Alt on Windows, Option on a Mac
    expect(text(bytesOfTypedKey({ key: "[", ctrl: true, alt: true }))).toBe("[");
    expect(text(bytesOfTypedKey({ key: "[", alt: true }))).toBe("[");
  });

  it("sends control codes with Ctrl", () => {
    expect(bytesOfTypedKey({ key: "c", ctrl: true })).toEqual([0x03]);
    expect(bytesOfTypedKey({ key: "Z", ctrl: true })).toEqual([0x1a]);
    expect(bytesOfTypedKey({ key: "[", ctrl: true })).toEqual([0x1b]);
    expect(bytesOfTypedKey({ key: " ", ctrl: true })).toEqual([0x00]);
    expect(bytesOfTypedKey({ key: "1", ctrl: true })).toBeUndefined();
  });

  it("sends Enter by the new line mode, and Backspace by the setting", () => {
    expect(bytesOfTypedKey({ key: "Enter" })).toEqual([0x0d]);
    expect(bytesOfTypedKey({ key: "Enter" }, VT_MODE_NEWLINE)).toEqual([0x0d, 0x0a]);
    expect(bytesOfTypedKey({ key: "Backspace" })).toEqual([0x08]);
    expect(bytesOfTypedKey({ key: "Backspace" }, 0, true)).toEqual([0x7f]);
    expect(bytesOfTypedKey({ key: "Tab" })).toEqual([0x09]);
    expect(bytesOfTypedKey({ key: "Escape" })).toEqual([0x1b]);
  });

  it("sends the VT100's sequences", () => {
    expect(text(bytesOfTypedKey({ key: "ArrowLeft" }))).toBe("\x1b[D");
    expect(text(bytesOfTypedKey({ key: "ArrowLeft" }, VT_MODE_CURSOR_KEYS))).toBe("\x1bOD");
    expect(text(bytesOfTypedKey({ key: "F1" }))).toBe("\x1bOP");
  });

  it("has nothing for modifiers, dead keys and letters outside ASCII", () => {
    for (const key of ["Shift", "Dead", "F5", "é", "ű", "Unidentified", "toString"]) {
      expect(bytesOfTypedKey({ key }), key).toBeUndefined();
    }
  });

  it("pastes lines with CR and leaves out what is not ASCII", () => {
    expect(text(bytesOfPastedText("a\r\nb\nc\td\x1b[2Jé"))).toBe("a\rb\rc\td[2J");
  });
});
