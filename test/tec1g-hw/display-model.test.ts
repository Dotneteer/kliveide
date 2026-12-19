import { describe, expect, it } from "vitest";

import {
  TEC1G_LIGHT_BAR,
  TEC1G_LIGHT_DISCO,
  TEC1G_LIGHT_HALT
} from "@emu/machines/tec1g/tec1gFrontPanel";
import { createTec1gSession, tec1gMon3Path, type Tec1gTestSession } from "../harness/tec1g";

/*
 * The TEC-1G's light model (`dev/plans/TEC1G_PLAN.md` milestone d; `tec1g-display.c`, `common/wasm/indicators.c`):
 * the monitors' scans steady at full brightness, the disco LEDs, the STATUS bar and HALT.
 *
 * `IND_DUTY_REF` is 0.10. Measured on the core from the I/O log's digit-latch writes over one frame at 4 MHz: MON3
 * keeps each digit lit 15.05-15.20 % of the time (menu and data entry), MON-1B 11.09 %, as on the TEC-1. The
 * reference sits under the lower.
 */

/** The eight brightness bytes of digit `d` (0 = rightmost) */
const digit = (s: Tec1gTestSession, d: number) => Array.from(s.machine.getIndicatorBuffer("persisted").slice(d * 8, d * 8 + 8));
const lights = (s: Tec1gTestSession, from: number, count: number) =>
  Array.from(s.machine.getIndicatorBuffer("persisted").slice(from, from + count));

describe("TEC-1G display model", () => {
  it.skipIf(!tec1gMon3Path())("shows MON3's 4000 00 at full brightness", async () => {
    const s = await createTec1gSession();
    s.bootToPrompt().keysIn("AD").runFrames(20);
    expect(s.litText().replace(/\./g, "")).toBe("400000");
    for (let d = 0; d < 6; d++) expect(digit(s, d).every((b) => b === 0 || b === 255), `digit ${d}`).toBe(true);
  });

  it("shows MON-1B's 0800 00 at full brightness", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "keypad" });
    s.bootToPrompt().runFrames(20);
    expect(s.litText()).toBe("08000.0.");
    for (let d = 0; d < 6; d++) expect(digit(s, d).every((b) => b === 0 || b === 255), `digit ${d}`).toBe(true);
  });

  for (const [pattern, colour, lit] of [
    [0x11, "red", [255, 0, 0, 255, 0, 0]],
    [0x22, "green", [0, 255, 0, 0, 255, 0]],
    [0x44, "blue", [0, 0, 255, 0, 0, 255]]
  ] as const) {
    it(`lights both disco LEDs ${colour} with segments ${pattern.toString(16)}h on digit-latch bit 6 (DIAGs)`, async () => {
      const s = await createTec1gSession({ rom: "mon1b", nmi: "none" });
      // --- LD A,pattern; OUT (2),A; LD A,40h; OUT (1),A; JR $
      s.poke(0x1000, [0x3e, pattern, 0xd3, 0x02, 0x3e, 0x40, 0xd3, 0x01, 0x18, 0xfe]);
      s.machine.pc = 0x1000;
      s.runFrames(10);
      expect(lights(s, TEC1G_LIGHT_DISCO, 6)).toEqual(lit);
      // --- No digit shows it
      for (let d = 0; d < 6; d++) expect(digit(s, d)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    });
  }

  it("the STATUS bar shows the system latch, bit 0 (/SHADOW) lit while it is 0", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "none" });
    // --- LD A,86h; OUT (FFh),A: CAPS, EXPAND, PROTECT, shadow on (bit 0 clear)
    s.poke(0x1000, [0x3e, 0x86, 0xd3, 0xff, 0x18, 0xfe]);
    s.machine.pc = 0x1000;
    s.runFrames(10);
    expect(lights(s, TEC1G_LIGHT_BAR, 8)).toEqual([255, 255, 255, 0, 0, 0, 0, 255]);
  });

  it("lights HALT while the CPU is halted", async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "none" });
    s.poke(0x1000, [0xf3, 0x76]);
    s.machine.pc = 0x1000;
    s.runFrames(10);
    expect(lights(s, TEC1G_LIGHT_HALT, 1)).toEqual([255]);
  });
});
