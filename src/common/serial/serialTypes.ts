/*
 * The Serial Terminal's view of a machine's serial line (`dev/plans/TEC1G_PLAN.md` §3.7, D14): machine-neutral, so
 * any core with a bit-banged line (`common/wasm/trainer/bitbang-serial.c`) or a UART can serve it.
 */

/** One byte the machine sent */
export type SerialByte = { value: number; framingError?: boolean };

/** The baud rates the terminal offers: MON3's (RP §10, M3 3284-3296) */
export const SERIAL_BAUD_RATES = [1200, 2400, 4800, 9600, 14400] as const;
export const SERIAL_DEFAULT_BAUD = 4800;

/** Whether a received byte is a line break (the line held low over a whole frame), which a terminal does not print */
export function isSerialBreak(b: SerialByte): boolean {
  return !!b.framingError && b.value === 0;
}

/** The machines whose core has a serial line the terminal can talk to */
export const SERIAL_MACHINES: readonly string[] = ["tec1g"];

/** What the terminal sends for Enter */
export type SerialLineEnding = "cr" | "lf" | "crlf";
export const SERIAL_LINE_ENDINGS: Record<SerialLineEnding, string> = { cr: "\r", lf: "\n", crlf: "\r\n" };

/**
 * Turns received bytes into terminal text, keeping a CR that may pair with the next call's LF: CR LF and a lone LF
 * end a line, a lone CR ends one too (MON3 sends CR LF), BS deletes the last character, other control characters
 * except TAB are left out, and a byte with a framing error shows as U+FFFD (a break, 00h with one, shows nothing).
 */
export function appendSerialText(
  text: string,
  bytes: readonly SerialByte[],
  pendingCr: boolean
): { text: string; pendingCr: boolean } {
  let out = text;
  let cr = pendingCr;
  for (const b of bytes) {
    if (isSerialBreak(b)) continue;
    if (b.framingError) {
      out += "\uFFFD";
      cr = false;
      continue;
    }
    const v = b.value;
    if (v === 0x0a) {
      if (!cr) out += "\n";
      cr = false;
      continue;
    }
    cr = false;
    if (v === 0x0d) {
      out += "\n";
      cr = true;
    } else if (v === 0x08) {
      if (out.length > 0 && !out.endsWith("\n")) out = out.slice(0, -1);
    } else if (v === 0x09 || v >= 0x20) {
      out += String.fromCharCode(v);
    }
  }
  return { text: out, pendingCr: cr };
}
