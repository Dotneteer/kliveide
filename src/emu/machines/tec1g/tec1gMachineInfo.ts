import type { MachineModel } from "@common/machines/info-types";

import { MC_TEC1G_CLOCK, MC_TEC1G_NMI, MC_TEC1G_ROM } from "@common/machines/constants";
import { TEC1_RC_CLOCKS, tec1TactsInFrame } from "../tec1/tec1MachineInfo";

/**
 * The TEC-1G: its model and the facts the host, the core and the renderer share (`dev/plans/TEC1G_PLAN.md` §2, §5.3,
 * decisions D3, D5, D6, D10). The hardware facts and their sources are in `dev/research/tec-1g/README.md` (RP).
 */

/** FAST: X1, a 4 MHz oscillator module, undivided (RP §3) */
export const TEC1G_CLOCK_FAST = 4_000_000;
/**
 * SLOW: the TEC-1's RC oscillator, the same parts (RP §3), so the TEC-1's settings (D5). 500 kHz is preselected: DIAGs'
 * readme puts the slow clock "around 500KHz" (open question Q5).
 */
export const TEC1G_SLOW_CLOCKS = TEC1_RC_CLOCKS;
export const TEC1G_SLOW_DEFAULT = 500_000;
/** Every clock setting, in the Machine menu's order */
export const TEC1G_CLOCKS = [TEC1G_CLOCK_FAST, ...TEC1G_SLOW_CLOCKS] as const;

/** The frame: about 20 ms, a whole number of T-states, as the TEC-1's (D6) */
export const tec1gTactsInFrame = tec1TactsInFrame;

/** JP1's positions, `tec1g-board.c`'s numbers (RP §8) */
export const TEC1G_NMI_SOURCES = { keypad: 0, halt: 1, none: 2 } as const;
export type Tec1gNmiSource = keyof typeof TEC1G_NMI_SOURCES;

/** U9's contents, `tec1g-board.c`'s numbers (RP §4.4) */
export const TEC1G_U9_CONTENTS = { empty: 0, ram: 1, rom: 2 } as const;
export type Tec1gU9Content = keyof typeof TEC1G_U9_CONTENTS;

/** The CONFIG DIP switches as port 03h reads them (RP §5.2) */
export const TEC1G_CONFIG_K = 0x01;
export const TEC1G_CONFIG_P = 0x02;
export const TEC1G_CONFIG_E = 0x04;

/**
 * The one model (D3): the board v1.21+, schematic v1.22. The default (D10) is the kit as the MON3 guide describes it:
 * MON3 + DIAGs in a 27C256, SW3 on MON3, JP1 open, CONFIG all off, U9 empty, FAST.
 */
export const TEC1G_MODELS: MachineModel[] = [
  {
    modelId: "tec1g",
    displayName: "TEC-1G",
    config: { [MC_TEC1G_ROM]: "mon3diags", [MC_TEC1G_CLOCK]: TEC1G_CLOCK_FAST, [MC_TEC1G_NMI]: "none" }
  }
];

/** The memory map (RP §4.2) */
export const TEC1G_SHADOW_END = 0x07ff;
export const TEC1G_RAM_END = 0x7fff;
export const TEC1G_BANK1_START = 0x4000;
export const TEC1G_U9_START = 0x8000;
export const TEC1G_U9_END = 0xbfff;
export const TEC1G_ROM_WINDOW = 0xc000;

/** Where the core keeps each chip in its store (`tec1g-memory.c`) */
export const TEC1G_STORE_ROM = 0x00000;
export const TEC1G_STORE_RAM = 0x10000;
export const TEC1G_STORE_U9 = 0x18000;

/** The serial line's speeds: MON3's (RP §10, M3 3284-3296) */
export const TEC1G_BAUD_RATES = [1200, 2400, 4800, 9600, 14400] as const;
export const TEC1G_DEFAULT_BAUD = 4800;
