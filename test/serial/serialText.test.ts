import { describe, expect, it } from "vitest";

import { appendSerialText, type SerialByte } from "@common/serial/serialTypes";

const bytes = (s: string): SerialByte[] => Array.from(s, (c) => ({ value: c.charCodeAt(0) }));

describe("Serial Terminal text", () => {
  it("ends a line on CR LF, a lone LF and a lone CR", () => {
    expect(appendSerialText("", bytes("a\r\nb\nc\rd"), false).text).toBe("a\nb\nc\nd");
  });

  it("keeps a CR across calls so its LF does not add a second line", () => {
    const first = appendSerialText("", bytes("TEC-1G Connected\r"), false);
    expect(first.pendingCr).toBe(true);
    expect(appendSerialText(first.text, bytes("\n>"), first.pendingCr).text).toBe("TEC-1G Connected\n>");
  });

  it("deletes on BS within a line, drops other controls, keeps TAB", () => {
    expect(appendSerialText("ab\n", bytes("cd\b\x07\te"), false).text).toBe("ab\nc\te");
  });

  it("shows a framing error as U+FFFD and leaves a break out", () => {
    const text = appendSerialText("", [{ value: 0x41, framingError: true }, { value: 0, framingError: true }, { value: 0x42 }], false).text;
    expect(text).toBe("\uFFFDB");
  });
});
