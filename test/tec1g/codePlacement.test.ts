import { describe, expect, it } from "vitest";

import { isTec1gPlacementProblem, placeTec1gCode, tec1gPlacementOptionsOf } from "@common/tec1g/codePlacement";
import { tec1gActiveMonitor } from "@common/tec1g/monitors";
import { MC_TEC1G_MON3_FILE, MC_TEC1G_ROM, MC_TEC1G_ROM_A14, MC_TEC1G_U9 } from "@common/machines/constants";

/*
 * The TEC-1G's placement rules (`dev/plans/TEC1G_PLAN.md` §3.8, D15) and which monitor the chip and switches select
 * (§3.4, RP §4.3).
 */

const seg = (startAddress: number, length = 4) => ({ startAddress, emittedCode: new Array(length).fill(0) });
const problem = (r: ReturnType<typeof placeTec1gCode>) => (isTec1gPlacementProblem(r) ? r.code : "ok");

describe("TEC-1G monitor selection", () => {
  it("follows the chip, SW3 and SW4, and whether MON3 is loaded", () => {
    const at = (rom: string, a14 = false, a15 = false, mon3Loaded = true) =>
      tec1gActiveMonitor({ rom, romA14: a14, romA15: a15, mon3Loaded });
    expect(at("mon3diags")).toBe("mon3");
    expect(at("mon3diags", true)).toBe("diags");
    expect(at("mon3diags", false, false, false)).toBe("diags");
    expect(at("mon3diagsmon1b", false, true)).toBe("mon1b");
    expect(at("mon3diagsmon1b", true, true)).toBe("unknown");
    expect(at("mon1b2")).toBe("mon2");
    expect(at("mon1b2", true)).toBe("mon1b");
    expect(at("file")).toBe("unknown");
  });
});

describe("TEC-1G code placement", () => {
  it("under MON3: 1000h-7FFFh is the user's, 0000h-0FFFh MON3's, C000h up ROM, 8000h only with RAM in U9", () => {
    const mon3 = { monitor: "mon3" as const };
    expect(problem(placeTec1gCode(mon3, [seg(0x4000)], 0x4000))).toBe("ok");
    expect(problem(placeTec1gCode(mon3, [seg(0x1000)], 0x1000))).toBe("ok");
    expect(problem(placeTec1gCode(mon3, [seg(0x0900)], 0x0900))).toBe("monitor");
    expect(problem(placeTec1gCode(mon3, [seg(0xc000)], 0xc000))).toBe("rom");
    expect(problem(placeTec1gCode(mon3, [seg(0x8000)], 0x8000))).toBe("noMemory");
    expect(problem(placeTec1gCode({ ...mon3, u9Ram: true }, [seg(0x8000)], 0x8000))).toBe("ok");
  });

  it("under a TEC-1 monitor: the TEC-1's rules, the shadow as ROM, and 1000h-7FFFh as RAM", () => {
    const mon1b = { monitor: "mon1b" as const };
    expect(problem(placeTec1gCode(mon1b, [seg(0x0900)], 0x0900))).toBe("ok");
    expect(problem(placeTec1gCode(mon1b, [seg(0x7000)], 0x7000))).toBe("ok");
    expect(problem(placeTec1gCode(mon1b, [seg(0x0100)], 0x0100))).toBe("rom");
    expect(problem(placeTec1gCode(mon1b, [seg(0x0fd0)], 0x0fd0))).toBe("monitor");
  });

  it("reads its options from the machine configuration", () => {
    expect(
      tec1gPlacementOptionsOf({ [MC_TEC1G_ROM]: "mon3diags", [MC_TEC1G_MON3_FILE]: "/x/mon3.rom", [MC_TEC1G_U9]: "ram" })
    ).toEqual({ monitor: "mon3", u9Ram: true });
    expect(tec1gPlacementOptionsOf({ [MC_TEC1G_ROM]: "mon3diags", [MC_TEC1G_ROM_A14]: true })).toEqual({
      monitor: "diags",
      u9Ram: false
    });
  });
});
