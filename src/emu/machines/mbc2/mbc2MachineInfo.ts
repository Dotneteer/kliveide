import type { MachineModel } from "@common/machines/info-types";

/**
 * The Z80-MBC2: the facts the host, the core and the renderer share. The hardware facts and their
 * sources are in `dev/research/z80-mbc2/README.md` (RP).
 */

/** The two speeds of the 16 MHz board (RP §3); 4 MHz is what a new board starts with (plan D5) */
export const MBC2_CLOCK_HIGH = 8_000_000;
export const MBC2_CLOCK_LOW = 4_000_000;

/** The frame: 20 ms of machine time (`mbc2ApplyClockSpeed`); the board has no video */
export const MBC2_FRAMES_PER_SECOND = 50;
export function mbc2TactsInFrame(clockHz: number): number {
  return Math.floor((clockHz + MBC2_FRAMES_PER_SECOND / 2) / MBC2_FRAMES_PER_SECOND);
}

/** The line speeds IOS offers (RP §5.4) */
export const MBC2_BAUD_RATES = [600, 1200, 2400, 4800, 9600, 19200, 28800, 38400, 57600, 115200] as const;
export const MBC2_DEFAULT_BAUD = 115200;

/** The two terminals (plan D6): a VT100 of 24 rows (`terminalScreen.ts`), and the uTerm with 30 (RP §11) */
export type Mbc2Terminal = "vt100" | "uterm";

/** RAM: four banks of 32K (RP §4) */
export const MBC2_RAM_KB = 128;

/** The board has one version (A040618, 2018) */
export const MBC2_MODELS: MachineModel[] = [{ modelId: "mbc2", displayName: "Z80-MBC2", config: {} }];
