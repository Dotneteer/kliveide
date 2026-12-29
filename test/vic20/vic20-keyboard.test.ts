import { describe, expect, it } from "vitest";

import { C64KeyCode } from "@emu/machines/commodore/c64/C64KeyCode";
import { Vic20KeyCode } from "@emu/machines/commodore/vic20/Vic20KeyCode";
import { vic20KeyMappings } from "@emu/machines/commodore/vic20/Vic20KeyMappings";

import { VIC20_KEYS } from "../harness/vic20/keys";

/* The host's key codes against the matrix the KERNAL itself named (`test/harness/vic20/keys.ts`) */

/** The harness's names where they differ from the key codes' */
const NAMES: Record<string, string> = {
  "+": "Plus", "-": "Minus", "*": "Star", ";": "Semicolon", ":": "Colon", ",": "Comma", ".": "Period", "/": "Slash",
  "=": "Equal", "@": "At", " ": "Space", POUND: "Pound", DEL: "Del", LEFT_ARROW: "LeftArrow", RETURN: "Return", CTRL: "Ctrl",
  RIGHT: "CrsrRight", DOWN: "CrsrDown", STOP: "RunStop", LSHIFT: "LShift", RSHIFT: "RShift", CBM: "Cbm", UP_ARROW: "UpArrow",
  HOME: "Home"
};

describe("The VIC-20's key codes", () => {
  it("are the matrix positions the KERNAL reads", () => {
    const expected = Object.fromEntries(
      Object.entries(VIC20_KEYS).map(([name, { pb, pa }]) => [NAMES[name] ?? (/^\d$/.test(name) ? `N${name}` : name), pb * 8 + pa])
    );
    expect(Vic20KeyCode).toEqual({ ...expected, Restore: 64 });
    expect(Object.keys(expected)).toHaveLength(64);
  });

  it("have the names of the C64's, whose keyboard is the same", () => {
    expect(Object.keys(Vic20KeyCode).sort()).toEqual(Object.keys(C64KeyCode).sort());
  });

  it("are all on the host keyboard", () => {
    const mapped = new Set(Object.values(vic20KeyMappings).flat());
    expect(Object.keys(Vic20KeyCode).filter((name) => !mapped.has(name))).toEqual([]);
    expect([...mapped].filter((name) => Vic20KeyCode[name as string] === undefined)).toEqual([]);
  });
});
