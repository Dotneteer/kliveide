import type { MachineModel } from "@common/machines/info-types";

/**
 * The Southern Cross Computer: its model and the facts the host, the core and the renderer share
 * (`dev/plans/SOUTHERN_CROSS_PLAN.md` §2, decisions D2, D4, D5). The hardware facts and their sources
 * are in `dev/research/southern-cross/README.md`.
 */

/** XTL1, 4.000 MHz, straight to the Z80's CLK: no divider (RP §3) */
export const SC_CLOCK_FAST = 4_000_000;

/**
 * The frame: 20 ms of machine time (D4). The board has no video timing, so the frame is only the unit
 * the IDE paces, draws and records by; 80,000 T at 4 MHz.
 */
export const SC_FRAMES_PER_SECOND = 50;
export const SC_TACTS_IN_FRAME = SC_CLOCK_FAST / SC_FRAMES_PER_SECOND;

/** The memory map (RP §4) */
export const SC_ROM_START = 0x0000;
export const SC_ROM_END = 0x1fff;
export const SC_RAM_START = 0x2000;
export const SC_RAM_END = 0x3fff;

/** The I/O ports (RP §5): IC3 decodes A0-A2 with A7 = 1 and A6 = 0, so each is mirrored at mask C7h */
export const SC_PORT_MASK = 0xc7;
export const SC_PORT_SEGMENTS = 0x84;
export const SC_PORT_SCAN = 0x85;
export const SC_PORT_KEYPAD = 0x86;
export const SC_PORT_STEPPER = 0x87;

/**
 * The monitor's RAM (SCM 1.8, `SCM18_Include.asm`; RP §10): the display buffer the scan routine
 * shows, rightmost digit first, and the current address
 */
export const SC_MON_DISBUF = 0x3f31;
export const SC_MON_ADRESS = 0x3f3b;

/**
 * SKEYIN, the monitor's "read a key" routine (system call 9, the table at 0100h): the monitor sits in it
 * whenever it waits for a key, so Run waits for it before pressing Fn 0 (§3.5). Found by running the ROM
 * (`test/sc-hw/inject.test.ts` pins it).
 */
export const SC_MON_KEY_POLL = 0x0478;

/** The one model (D2): board 3.3 with the 74C923 keyboard encoder */
export const SC_MODELS: MachineModel[] = [
  {
    modelId: "sc33",
    displayName: "Southern Cross 3.3",
    config: {}
  }
];
