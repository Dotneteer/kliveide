import type { MachineModel } from "@common/machines/info-types";

import { MC_TEC1_CLOCK, MC_TEC1_MONITOR } from "@common/machines/constants";

/**
 * The TEC-1: its models and the facts the host, the core and the renderer share (`dev/plans/TEC1_PLAN.md`
 * §2, §5.3, decisions D3-D5, D13). The hardware facts and their sources are in `dev/research/tec-1/README.md`.
 */

/**
 * The crystal module: a 3.5795 MHz colour-burst crystal divided by two (TE14 p21; RP §3), 1,789,772.5 Hz.
 * Klive's clock is an integer: 0.5 Hz high (0.3 ppm).
 */
export const TEC1_CLOCK_CRYSTAL = 1_789_773;
/** The TEC-1F's crystal (CRS `TEC-1F-6.pdf`); whether the board divides it is open question Q3 */
export const TEC1_CLOCK_1F = 4_000_000;
/**
 * The RC oscillator's settings (D5). The board's pot runs from 250 kHz to 2 MHz with no calibrated position
 * (TE10 p63); these are settings, not facts. 1 MHz is MAME's choice for the RC board.
 */
export const TEC1_RC_CLOCKS = [250_000, 500_000, 1_000_000, 2_000_000] as const;
/** Every clock setting, in the Machine menu's order */
export const TEC1_CLOCKS = [...TEC1_RC_CLOCKS, TEC1_CLOCK_CRYSTAL, TEC1_CLOCK_1F] as const;

/** The frame: about 20 ms of machine time, a whole number of T-states (D4; `tec1ApplyClockSpeed`) */
export const TEC1_FRAMES_PER_SECOND = 50;
export function tec1TactsInFrame(clockHz: number): number {
  return Math.floor((clockHz + TEC1_FRAMES_PER_SECOND / 2) / TEC1_FRAMES_PER_SECOND);
}

/** The board each model is (`tec1-board.c`'s profile numbers) */
export const TEC1_BOARD = { tec1: 0, tec1b: 1, tec1d: 2, tec1f: 3 } as const;
export type Tec1ModelId = keyof typeof TEC1_BOARD;

/**
 * The models (D3). `tec1` is the 1983 board and the TEC-1A (identical in use, TE12 p14); `tec1b` adds Shift;
 * `tec1d` is the 1B Rev.1, 1C and 1D (16-port decode, no mirror, the JMON resistor); `tec1f` is the TEC-1F in
 * 8K mode (its 2K mode is `tec1d`). The default (D13) is `tec1d` with the 2732 on MON-1B, what Talking
 * Electronics supplied from issue 14 on.
 */
export const TEC1_MODELS: MachineModel[] = [
  {
    modelId: "tec1d",
    displayName: "TEC-1D",
    config: { [MC_TEC1_MONITOR]: "mon1b2", [MC_TEC1_CLOCK]: TEC1_CLOCK_CRYSTAL }
  },
  {
    modelId: "tec1",
    displayName: "TEC-1",
    config: { [MC_TEC1_MONITOR]: "mon1", [MC_TEC1_CLOCK]: 1_000_000 }
  },
  {
    modelId: "tec1b",
    displayName: "TEC-1B",
    config: { [MC_TEC1_MONITOR]: "mon1b", [MC_TEC1_CLOCK]: TEC1_CLOCK_CRYSTAL }
  },
  {
    modelId: "tec1f",
    displayName: "TEC-1F",
    config: { [MC_TEC1_MONITOR]: "scm18", [MC_TEC1_CLOCK]: TEC1_CLOCK_1F }
  }
];

/** The memory map (RP §4) */
export const TEC1_ROM_START = 0x0000;
export const TEC1_RAM_START = 0x0800;
export const TEC1_RAM_END = 0x0fff;
export const TEC1_EXP_START = 0x1000;
export const TEC1_EXP_END = 0x17ff;
export const TEC1_UTIL_START = 0x3800;
export const TEC1F_ROM_END = 0x1fff;
export const TEC1F_RAM_START = 0x2000;
export const TEC1F_RAM_END = 0x3fff;

/** The I/O ports (RP §5) */
export const TEC1_PORT_KEYS = 0x00;
export const TEC1_PORT_DIGITS = 0x01;
export const TEC1_PORT_SEGMENTS = 0x02;
