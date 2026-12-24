import type { MachineModel } from "@common/machines/info-types";

/**
 * The RC2014's models: a kit is a set of modules on one backplane, and a model is a kit one can buy
 * (`dev/plans/RC2014_PLAN.md` §3.1). Nothing reads "which RC2014" from a literal: it comes from the profile. The
 * hardware facts and their sources are in `dev/research/rc2014/README.md` (RP).
 */

/** One crystal for the CPU and the serial chip (RP §3) */
export const RC2014_CLOCK = 7_372_800;
/** The frame: 20 ms of machine time; the kits have no video */
export const RC2014_TACTS_IN_FRAME = RC2014_CLOCK / 50;
/** The settings of the Pro's clock module (RP §3) */
const CLOCK_MODULE = [7_372_800, 3_686_400, 2_457_600, 1_843_200, 1_228_800, 921_600, 614_400, 307_200] as const;

/** The numbers of the core's configuration (`rc2014-config.c`) */
export const RC2014_MEMORY = { classic: 0, mini2: 1, pro: 2, mini2cpm: 3, zed: 4 } as const;
export const RC2014_SERIAL = { none: 0, acia: 1, sio: 2 } as const;

export type Rc2014Profile = {
  modelId: string;
  displayName: string;
  memory: (typeof RC2014_MEMORY)[keyof typeof RC2014_MEMORY];
  serial: (typeof RC2014_SERIAL)[keyof typeof RC2014_SERIAL];
  /** The Compact Flash module */
  compactFlash: boolean;
  /** The largest chip the ROM socket and its jumpers can address */
  romSocketSize: number;
  /** The largest ROM window the jumpers allow, in 8K pages; without jumpers, the window the machine starts with */
  maxRomPages: number;
  /** The jumpers choose a bank of the chip */
  romJumpers: boolean;
  /** The shipped monitor runs on it: it has RAM at 8000h without paging any in */
  runsMonitor: boolean;
  ramKb: number;
  /** The CPU's clocks, the usual one first */
  clocks: readonly number[];
};

export const RC2014_PROFILES: readonly Rc2014Profile[] = [
  {
    // --- RP §4: 8K of ROM at 0000h, picked out of a 64K chip by three jumpers, and 32K RAM at 8000h
    modelId: "classic2",
    displayName: "RC2014 Classic II",
    memory: RC2014_MEMORY.classic,
    serial: RC2014_SERIAL.acia,
    compactFlash: false,
    romSocketSize: 0x10000,
    maxRomPages: 1,
    romJumpers: true,
    runsMonitor: true,
    ramKb: 32,
    clocks: [RC2014_CLOCK]
  },
  {
    // --- RP §4: as the Classic II, with a 128K chip and 8K or 16K of it at 0000h
    modelId: "mini2",
    displayName: "RC2014 Mini II",
    memory: RC2014_MEMORY.mini2,
    serial: RC2014_SERIAL.acia,
    compactFlash: false,
    romSocketSize: 0x20000,
    maxRomPages: 2,
    romJumpers: true,
    runsMonitor: true,
    ramKb: 32,
    clocks: [RC2014_CLOCK]
  },
  {
    // --- RP §5, §8: the Mini II with its CP/M Upgrade Kit, a board for 64K RAM, the paging and Compact Flash
    modelId: "mini2cpm",
    displayName: "RC2014 Mini II CP/M",
    memory: RC2014_MEMORY.mini2cpm,
    serial: RC2014_SERIAL.acia,
    compactFlash: true,
    romSocketSize: 0x20000,
    maxRomPages: 2,
    romJumpers: true,
    runsMonitor: true,
    ramKb: 64,
    clocks: [RC2014_CLOCK]
  },
  {
    // --- RP §5, §7.2, §8: the Pageable ROM, the 64K RAM, the SIO/2, Compact Flash and the clock module
    modelId: "pro",
    displayName: "RC2014 Pro",
    memory: RC2014_MEMORY.pro,
    serial: RC2014_SERIAL.sio,
    compactFlash: true,
    romSocketSize: 0x10000,
    maxRomPages: 4,
    romJumpers: true,
    runsMonitor: true,
    ramKb: 64,
    clocks: CLOCK_MODULE
  },
  {
    // --- RP §6, §7.2, §8: 512K of ROM and 512K of RAM in pages of 16K. Its only software is RomWBW, a file of the user's
    modelId: "zedpro",
    displayName: "RC2014 Zed Pro",
    memory: RC2014_MEMORY.zed,
    serial: RC2014_SERIAL.sio,
    compactFlash: true,
    romSocketSize: 0x80000,
    maxRomPages: 2,
    romJumpers: false,
    runsMonitor: false,
    ramKb: 512,
    clocks: CLOCK_MODULE
  }
];

/** Whether port 38h takes the ROM out for the lower half of a 64K RAM (RP §5) */
export function rc2014HasPageRegister(memory: number): boolean {
  return memory === RC2014_MEMORY.pro || memory === RC2014_MEMORY.mini2cpm;
}
/** Whether the board leaves A13 out with an 8K window, so that the 8K repeats at 2000h (RP §4) */
export function rc2014RepeatsRom(memory: number): boolean {
  return memory === RC2014_MEMORY.mini2 || memory === RC2014_MEMORY.mini2cpm;
}

/** The largest ROM a model's CPU sees at once, in bytes; without a model, the largest any kit has */
export function rc2014RomSizeOf(modelId: string | undefined): number {
  const profile = RC2014_PROFILES.find((p) => p.modelId === modelId);
  return 0x2000 * (profile ? profile.maxRomPages : Math.max(...RC2014_PROFILES.map((p) => p.maxRomPages)));
}

/** The clock a configuration asks for; the usual one when the model has no such setting */
export function rc2014ClockOf(profile: Rc2014Profile, value: unknown): number {
  return profile.clocks.includes(Number(value)) ? Number(value) : profile.clocks[0];
}

/** A model's profile; the first one for an unknown model */
export function rc2014ProfileOf(modelId: string | undefined): Rc2014Profile {
  return RC2014_PROFILES.find((p) => p.modelId === modelId) ?? RC2014_PROFILES[0];
}

export const RC2014_MODELS: MachineModel[] = RC2014_PROFILES.map(({ modelId, displayName }) => ({
  modelId,
  displayName,
  config: {}
}));
