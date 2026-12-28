import type { MachineConfigSet, MachineModel } from "@common/machines/info-types";

import { MC_RC2014_RTC, MC_RC2014_RUN, MC_RC2014_SOUND } from "@common/machines/constants";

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
export const RC2014_SERIAL = { none: 0, acia: 1, sio: 2, uart: 3, uart2: 4 } as const;
/** The sound module's addresses, by the configuration's name for them (RP §14) */
export const RC2014_SOUND = { none: 0, rev5: 1, msx: 2, coleco: 3 } as const;
export type Rc2014Sound = keyof typeof RC2014_SOUND;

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
  },
  {
    // --- RP §6, §7.3, §8: as the Zed Pro, with one 16C550 for the serial line, and one clock
    modelId: "zed2",
    displayName: "RC2014 Zed II",
    memory: RC2014_MEMORY.zed,
    serial: RC2014_SERIAL.uart,
    compactFlash: true,
    romSocketSize: 0x80000,
    maxRomPages: 2,
    romJumpers: false,
    runsMonitor: false,
    ramKb: 512,
    clocks: [RC2014_CLOCK]
  },
  {
    // --- RP §6, §7.3, §8: two 16C550s and the clock module. ASSUMED: the second chip's jumper is at 88h (RP Q12)
    modelId: "zedpro2",
    displayName: "RC2014 Zed Pro II",
    memory: RC2014_MEMORY.zed,
    serial: RC2014_SERIAL.uart2,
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
/** Whether the serial line runs on one 16C550 or more */
export function rc2014HasUart(serial: number): boolean {
  return serial === RC2014_SERIAL.uart || serial === RC2014_SERIAL.uart2;
}
/** Whether there is a second serial port */
export function rc2014HasPortB(serial: number): boolean {
  return serial === RC2014_SERIAL.sio || serial === RC2014_SERIAL.uart2;
}
/** The places the sound module can have: the 68B50 answers at A0h too, where the MSX's are */
export function rc2014SoundsOf(profile: Rc2014Profile): Rc2014Sound[] {
  return profile.serial === RC2014_SERIAL.acia ? ["none", "rev5", "coleco"] : ["none", "rev5", "msx", "coleco"];
}
/** The sound module of a configuration */
export function rc2014SoundOf(profile: Rc2014Profile, config: MachineConfigSet | undefined): Rc2014Sound {
  return rc2014SoundsOf(profile).find((s) => s === config?.[MC_RC2014_SOUND]) ?? "none";
}
/** Whether the clock module is plugged in; only when the user asks for it: no kit has one */
export function rc2014HasRtc(config: MachineConfigSet | undefined): boolean {
  return config?.[MC_RC2014_RTC] === true;
}
/** Whether a kit runs CP/M 2.2 from its card (RP §9): the ROM pages out and there is a card. The Zed's CP/M is RomWBW's */
export function rc2014RunsCpm(profile: Rc2014Profile): boolean {
  return profile.compactFlash && rc2014HasPageRegister(profile.memory);
}
/** Whether Run starts programs under CP/M: a setting of a kit that can */
export function rc2014RunsUnderCpm(profile: Rc2014Profile, config: MachineConfigSet | undefined): boolean {
  return rc2014RunsCpm(profile) && config?.[MC_RC2014_RUN] === "cpm";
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
