/*
 * The monitors a TEC-1G runs (`dev/plans/TEC1G_PLAN.md` §3.4, §3.8, D13): which one the ROM chip and SW3/SW4 put in
 * the window, and what Run needs to start a program under it. Pure data; the facts are cited from the research pack
 * (`dev/research/tec-1g/README.md`, RP §n) and the monitors' own sources.
 *
 * The TEC-1's monitors run on the 1G from the shadow with JP1 on the keypad (RP §11, §14): their recipes are the
 * TEC-1's (`src/common/tec1/monitors.ts`), unchanged, because their RAM (0800h-0FFFh) is the 1G's RAM too.
 */

import { tec1MonitorOf, type Tec1RunRecipe } from "@common/tec1/monitors";
import { tec1gRomChoiceOf } from "@emu/machines/tec1g/Tec1gRoms";

/** A monitor in the window: MON3, DIAGs, a TEC-1 monitor, or none Klive knows (a user's chip, a blank quarter) */
export type Tec1gMonitorId = "mon3" | "diags" | "mon1" | "mon1a" | "mon1b" | "mon2" | "unknown";

/** What decides the window: the chip, the switches as the ROM sees them, and whether the user's MON3 is loaded */
export type Tec1gWindowState = { rom: string | undefined; romA14: boolean; romA15: boolean; mon3Loaded: boolean };

/** The monitor the window shows (RP §4.3, §11) */
export function tec1gActiveMonitor({ rom, romA14, romA15, mon3Loaded }: Tec1gWindowState): Tec1gMonitorId {
  const choice = tec1gRomChoiceOf(rom);
  switch (choice.id) {
    case "mon3diags":
      // --- Without the user's MON3, Klive builds the chip with DIAGs only (D2, plan §13 milestone 0)
      return !mon3Loaded || romA14 ? "diags" : "mon3";
    case "mon3diagsmon1b": {
      const quarter = (romA15 ? 2 : 0) + (romA14 ? 1 : 0);
      if (!mon3Loaded && quarter === 0) return "diags";
      return (["mon3", "diags", "mon1b", "unknown"] as const)[quarter];
    }
    case "diags":
      return "diags";
    case "mon1b2":
      // --- SW3 is the 2732's A11: high is the upper half, MON-1B (TE14 p12, RP §4.3)
      return romA14 ? "mon1b" : "mon2";
    case "mon1":
    case "mon1a":
    case "mon1b":
    case "mon2":
      return choice.id;
    default:
      return "unknown";
  }
}

/** Whether the monitor is one of the TEC-1's (it needs JP1 on the keypad: JS L15-16) */
export function isTec1MonitorOnTec1g(monitor: Tec1gMonitorId): boolean {
  return monitor === "mon1" || monitor === "mon1a" || monitor === "mon1b" || monitor === "mon2";
}

/** The TEC-1G's keys Run presses: the TEC-1's GO and AD codes (RP §6.1) */
const KEY_GO = 0x12;
const KEY_AD = 0x13;

/**
 * MON3 v1.6 (`mon3.z80`; the addresses are those of the BC25-16 binary, found by its code and proved on the core by
 * `test/tec1g-hw/mon3.test.ts`):
 * - the key loop is `mainLoop` (M3 461, C229h): it calls `scanDisplayBuff` and `scanKeys` (M3 1097, C5D1h), which polls
 *   /KDA at port 03h bit 6, in the LCD menu and in data entry alike;
 * - the edit address is CEL, 0886h (M3 97: STACK_TOP + 6), a word;
 * - AD leaves the menu for data entry (M3 692-695, `softBoot` keeps CEL) and, in data entry, only flips address/data
 *   (M3 506-513); GO then jumps to CEL with `softBoot` pushed and PROTECT applied if CONFIG P is on (M3 514-532).
 *   So AD GO starts the program from either state, as a learner's keys do.
 */
export type Tec1gRunRecipe = Tec1RunRecipe;

const MON3_RUN: Tec1gRunRecipe = { keyLoop: 0xc229, addressVariable: 0x0886, keys: [KEY_AD, KEY_GO] };

/** Run's recipe under a monitor, or undefined where there is none (DIAGs, an unknown chip) */
export function tec1gRunRecipe(monitor: Tec1gMonitorId): Tec1gRunRecipe | undefined {
  if (monitor === "mon3") return MON3_RUN;
  if (isTec1MonitorOnTec1g(monitor)) return tec1MonitorOf(monitor)?.run;
  return undefined;
}

export const TEC1G_RUN_KEYS = { go: KEY_GO, ad: KEY_AD } as const;
