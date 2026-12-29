/*
 * Static hardware facts of every registered machine model, for the Select Machine dialog's hardware
 * sheet (`dev/plans/MACHINE_SELECT_DIALOG_PLAN.md` §4.2, §5.1b).
 *
 * Why a table: most of these numbers live inside the machine hosts or the WASM C cores, and the
 * dialog must not instantiate a machine to read them. Three rules keep the table honest:
 *
 * 1. **Derive what the registry already says** - RAM from `MC_MEM_SIZE` / `MC_Z88_INTRAM`, banks from
 *    `MF_BANK`, the clock multiplier from `MF_ALLOW_CLOCK_MULTIPLIER`, PAL/NTSC from `MC_SCREEN_FREQ`,
 *    floppy drives from `MC_DISK_SUPPORT`, the Z88 ROM and keyboard from the model config. Those are
 *    resolved by `getHardwareSpec`, never written here.
 * 2. **Import a constant where a host exports one** (`ZX8081_*`, `Z88_*`).
 * 3. **Everything else is checked against the running cores** by `test/machines/hardware-specs*.test.ts`.
 *    A fact no source pins down (ZX81 lines per frame, the ZX80's line length) is left out and the
 *    sheet shows "—"; nothing here is written from memory.
 *
 * Texts (`dev/ai/localization.md`, D7): a plain string is a technical value shown as it is (chip,
 * CPU and product names, `4 MB`, `KERNAL`); a sentence or plain word is a `tx(key)` message, which
 * `getHardwareSpec` translates when the dialog reads the spec.
 *
 * Must stay free of emulator and renderer imports: it is read by the dialog in both windows.
 */
import type { MachineInfo } from "./info-types";
import { t, type MessageArgs } from "@common/i18n/i18n";
import type { MessageKey } from "@common/i18n/keys.generated";
import {
  MC_DISK_SUPPORT,
  MC_MEM_SIZE,
  MC_SCREEN_FREQ,
  MC_Z88_INTRAM,
  MC_Z88_KEYBOARD,
  MC_Z88_SLOT0,
  MC_ZX80_ROM8K,
  MF_ALLOW_CLOCK_MULTIPLIER,
  MF_BANK,
  MI_SPECTRUM_128,
  MI_SPECTRUM_3E,
  MI_SPECTRUM_48,
  MI_TIMEX,
  MI_SCORPION,
  MI_Z88,
  MI_ZX80,
  MI_ZX81,
  MI_ZXNEXT,
  MI_HT1080Z,
  MI_TVC,
  MI_ENTERPRISE,
  MI_SAM_COUPE,
  MI_C64,
  MI_VIC20,
  MI_SOUTHERN_CROSS,
  MI_TEC1,
  MI_TEC1G,
  MI_MBC2,
  MI_RC2014
} from "./constants";
import {
  ZX80_ROM,
  ZX81_ROM,
  ZX8081_BASE_CLOCK_FREQUENCY,
  ZX8081_TACTS_IN_FRAME_NTSC,
  ZX8081_TACTS_IN_FRAME_PAL
} from "@emu/machines/zx8081/zx8081MachineInfo";
import {
  Z88_BASE_CLOCK_FREQUENCY,
  Z88_TACTS_IN_FRAME,
  Z88_UI_FRAME_FREQUENCY
} from "@emu/machines/z88/z88MachineInfo";
import {
  HT1080Z_CLOCK_64,
  HT1080Z_CLOCK_S12,
  HT1080Z_LINES_PER_FRAME,
  HT1080Z_PIXEL_ASPECT,
  HT1080Z_SCREEN_HEIGHT,
  HT1080Z_SCREEN_WIDTH,
  HT1080Z_TACTS_IN_FRAME,
  HT1080Z_TACTS_PER_LINE
} from "@emu/machines/ht1080z/ht1080zMachineInfo";
import { HT1080Z_ROM_SETS, type Ht1080zRomSetId } from "@emu/machines/ht1080z/Ht1080zRoms";
import {
  TVC_CLOCK,
  TVC_LINES_PER_FRAME,
  TVC_PIXEL_ASPECT,
  TVC_SCREEN_HEIGHT,
  TVC_SCREEN_WIDTH,
  TVC_TACTS_IN_FRAME,
  TVC_TACTS_PER_LINE
} from "@emu/machines/tvc/tvcMachineInfo";
import { TVC_ROM_SETS, type TvcRomSetId } from "@emu/machines/tvc/TvcRoms";
import {
  EP_CLOCK,
  EP_PIXEL_ASPECT,
  EP_SCREEN_HEIGHT,
  EP_SCREEN_WIDTH,
  EP_TACTS_IN_FRAME
} from "@emu/machines/enterprise/epMachineInfo";
import { EP_ROM_SETS, type EpRomSetId } from "@emu/machines/enterprise/EpRoms";
import {
  SAM_CLOCK,
  SAM_LINES_PER_FRAME,
  SAM_PIXEL_ASPECT,
  SAM_SCREEN_HEIGHT,
  SAM_SCREEN_WIDTH,
  SAM_TACTS_IN_FRAME,
  SAM_TACTS_PER_LINE
} from "@emu/machines/samcoupe/samMachineInfo";
import { SAM_DEFAULT_ROM, SAM_ROM_IMAGES } from "@emu/machines/samcoupe/SamRoms";
import { C64_SCREEN_WIDTH, C64_TIMINGS } from "@emu/machines/commodore/c64/c64MachineInfo";
import { C64_PROFILES, type C64Profile } from "@emu/machines/commodore/c64/c64Profiles";
import { VIC20_TIMINGS } from "@emu/machines/commodore/vic20/vic20MachineInfo";
import { VIC20_BASIC_ROM, VIC20_PROFILES, type Vic20Profile } from "@emu/machines/commodore/vic20/vic20Profiles";
import { CBM_ROMS } from "@common/commodore/cbmRoms";
import { SC_CLOCK_FAST, SC_TACTS_IN_FRAME } from "@emu/machines/southernCross/scMachineInfo";
import { SC_MONITOR_ROM, SC_ROM_SIZE } from "@emu/machines/southernCross/ScRoms";
import { TEC1_CLOCK_1F, TEC1_CLOCK_CRYSTAL, tec1TactsInFrame } from "@emu/machines/tec1/tec1MachineInfo";
import { TEC1G_CLOCK_FAST, tec1gTactsInFrame } from "@emu/machines/tec1g/tec1gMachineInfo";
import { MBC2_CLOCK_LOW, MBC2_RAM_KB, mbc2TactsInFrame } from "@emu/machines/mbc2/mbc2MachineInfo";
import { RC2014_MONITOR_ROM } from "@emu/machines/rc2014/Rc2014Roms";
import { RC2014_CLOCK, RC2014_PROFILES, RC2014_TACTS_IN_FRAME } from "@emu/machines/rc2014/rc2014Profiles";
import { TERMINAL_SCREEN_HEIGHT, TERMINAL_SCREEN_WIDTH } from "@emu/machines/z80board/terminalScreen";
import { TEC1G_MON3_ROM } from "@emu/machines/tec1g/Tec1gRoms";
import { TEC1_MON1_ROM, TEC1_MON1B_ROM, TEC1_MON1B2_ROM, TEC1_SCM18_1F_ROM, type Tec1RomImage } from "@emu/machines/tec1/Tec1Roms";
import { getP3RomSet } from "@emu/machines/zxSpectrumP3e/p3RomSets";
import { TIMEX_MODELS_INFO } from "@emu/machines/timex/timexModels";
import { SP128_TIMINGS } from "@emu/machines/zxSpectrum128/sp128Timings";

/** A text of the table: a technical value kept verbatim, or a message translated on read */
type SpecText = string | { key: MessageKey; args?: MessageArgs };

/** A translated text of the table */
const tx = (key: MessageKey, args?: MessageArgs): SpecText => ({ key, args });

function text(value: SpecText): string;
function text(value: SpecText | undefined): string | undefined;
function text(value: SpecText | undefined): string | undefined {
  if (value === undefined) return undefined;
  return typeof value === "string" ? value : t(value.key, value.args);
}

/** The monitor of the RC2014 kits that run it */
const RC2014_ROM: RomSource = { id: RC2014_MONITOR_ROM.name, kb: RC2014_MONITOR_ROM.size / 1024 };

/** One ROM image the machine loads */
export type RomImage = { id: string; kb: number; role?: string };

/** Frame timing, in the CPU's own clock unit */
export type FrameTiming = {
  unit: "T-states" | "cycles";
  perLine?: number;
  linesPerFrame?: number;
  perFrame?: number;
  /** Frames per second. Derived from the clock and `perFrame` when omitted. */
  frameHz?: number;
  /** A second refresh rate, e.g. the Z88 LCD's */
  displayHz?: number;
  note?: string;
};

/** The picture */
export type DisplaySpec = {
  /** `led`: a front panel of seven-segment digits; width is its digits, height its rows. `terminal`: a serial terminal */
  kind: "crt" | "lcd" | "led" | "terminal";
  /** The bitmap/paper area */
  width: number;
  height: number;
  /** The visible raster, border included (equal to width/height for an LCD) */
  rasterWidth: number;
  rasterHeight: number;
  /** Says what the raster is when it is not "with border" */
  rasterLabel?: string;
  /**
   * A raster dot's width over its height (the machine's `getAspectRatio`); square when omitted. The
   * sheet's drawing uses it, so a raster of narrow dots is not drawn twice as wide.
   */
  pixelAspect?: number;
  /**
   * The same for the bitmap/paper size, when it counts other dots than the raster (the Next's paper
   * is 256 Spectrum pixels, its raster half-pixels); `pixelAspect` when omitted.
   */
  paperPixelAspect?: number;
  colours: string;
  attributes?: string;
  text?: string;
  layers?: string;
  videoChip?: string;
  otherSizes?: string;
};

/** A model's hardware facts, as the sheet shows them */
export type HardwareSpecEntry = {
  cpu: string;
  clockHz: number;
  turbo?: string;
  rom: RomImage[];
  /** RAM when the model config does not say (`MC_MEM_SIZE`, `MC_Z88_INTRAM`) */
  ramKb: number;
  bankKb?: number;
  addressSpace?: string;
  display: DisplaySpec;
  timing: FrameTiming;
  sound: string[];
  media: string[];
  /**
   * The short names of the media for the machine list's chips, in `media` order; a medium the
   * model lacks ("No floppy drive") has none
   */
  mediaChips: string[];
  input: { label: string; value: string }[];
};

/** A storage medium: the sheet's text and, unless the model lacks it, the chip's short name */
type Medium = { text: SpecText; chip?: SpecText };

type RomSource = { id: string; kb: number; role?: SpecText };

type DisplaySource = Omit<DisplaySpec, "rasterLabel" | "colours" | "attributes" | "text" | "layers" | "otherSizes"> & {
  rasterLabel?: SpecText;
  colours: SpecText;
  attributes?: SpecText;
  text?: SpecText;
  layers?: SpecText;
  otherSizes?: SpecText;
};

type TimingSource = Omit<FrameTiming, "note"> & { note?: SpecText };

/** What the table stores for a machine, optionally overridden per model */
type SpecSource = {
  /** The video standard, when the model's configuration (`MC_SCREEN_FREQ`) does not say it */
  standard?: "PAL" | "NTSC";
  cpu: string;
  clockHz: number;
  turbo?: SpecText;
  rom: RomSource[];
  ramKb: number;
  bankKb?: number;
  addressSpace?: SpecText;
  display: DisplaySource;
  timing: TimingSource;
  sound: SpecText[];
  media: Medium[];
  input: { label: SpecText; value: SpecText }[];
};

type Overrides = Partial<Omit<SpecSource, "display" | "timing">> & {
  display?: Partial<DisplaySource>;
  timing?: Partial<TimingSource>;
};

type MachineSpecs = { base: SpecSource; models?: Record<string, Overrides> };

/** A TEC-1 model's sheet: its clock, its monitor ROM, its RAM and its keypad (`tec1MachineInfo.ts`) */
function tec1Sheet(clockHz: number, rom: Tec1RomImage, ramKb: number, keypad: MessageKey): SpecSource {
  return {
    cpu: "Zilog Z80",
    clockHz,
    rom: [{ id: rom.name, kb: rom.size / 1024, role: tx("hardware.rom.tec1Monitor") }],
    ramKb,
    display: {
      kind: "led",
      width: 6,
      height: 1,
      rasterWidth: 6,
      rasterHeight: 1,
      colours: tx("hardware.colours.redLed"),
      text: tx("hardware.text.tec1")
    },
    timing: { unit: "T-states", perFrame: tec1TactsInFrame(clockHz), note: tx("hardware.timing.tec1") },
    sound: [tx("hardware.sound.tec1")],
    media: [],
    input: [{ label: tx("hardware.input.keypad"), value: tx(keypad) }]
  };
}

/** A C64 model's sheet from its profile (`c64Profiles.ts`): its CPU, clock, KERNAL, VIC-II, timing and SID */
function c64Sheet(profile: C64Profile): SpecSource {
  const timing = C64_TIMINGS[profile.timing];
  return {
    cpu: profile.cpuName,
    clockHz: timing.clockHz,
    rom: [
      { id: "901226-01", kb: 8, role: tx("hardware.rom.c64Basic") },
      { id: CBM_ROMS[profile.kernal].part, kb: 8, role: tx("hardware.rom.c64Kernal") },
      { id: "901225-01", kb: 4, role: tx("hardware.rom.c64Chargen") }
    ],
    ramKb: 64,
    addressSpace: tx("hardware.addressSpace.c64"),
    display: {
      kind: "crt",
      width: 320,
      height: 200,
      rasterWidth: C64_SCREEN_WIDTH,
      rasterHeight: timing.height,
      pixelAspect: timing.pixelAspect,
      colours: tx("hardware.colours.c64"),
      videoChip: `VIC-II ${profile.vicName}`
    },
    timing: {
      unit: "cycles",
      perLine: timing.cyclesPerLine,
      linesPerFrame: timing.lines,
      perFrame: timing.cyclesPerLine * timing.lines,
      note: tx("hardware.timing.c64")
    },
    sound: [tx(profile.sid === "8580" ? "hardware.sound.c64c" : "hardware.sound.c64")],
    media: [],
    input: [{ label: KEYBOARD, value: tx("hardware.keyboard.c64") }]
  };
}

/** A VIC-20 model's sheet from its profile (`vic20Profiles.ts`): its ROMs, VIC and timing */
function vic20Sheet(profile: Vic20Profile): SpecSource {
  const timing = VIC20_TIMINGS[profile.timing];
  return {
    standard: profile.timing === "ntsc" ? "NTSC" : "PAL",
    cpu: "MOS 6502",
    clockHz: timing.clockHz,
    rom: [
      { id: CBM_ROMS[VIC20_BASIC_ROM].part, kb: 8, role: tx("hardware.rom.vic20Basic") },
      { id: CBM_ROMS[profile.kernal].part, kb: 8, role: tx("hardware.rom.vic20Kernal") },
      { id: CBM_ROMS[profile.chargen].part, kb: 4, role: tx("hardware.rom.vic20Chargen") }
    ],
    ramKb: 5,
    addressSpace: tx("hardware.addressSpace.vic20"),
    display: {
      kind: "crt",
      width: 176,
      height: 184,
      rasterWidth: timing.width,
      rasterHeight: timing.height,
      pixelAspect: timing.pixelAspect,
      colours: tx("hardware.colours.vic20"),
      videoChip: `VIC ${profile.vicName}`
    },
    timing: {
      unit: "cycles",
      perLine: timing.cyclesPerLine,
      linesPerFrame: timing.lines,
      perFrame: timing.cyclesPerLine * timing.lines,
      note: tx("hardware.timing.vic20")
    },
    sound: [tx("hardware.sound.vic20")],
    media: [],
    input: [{ label: KEYBOARD, value: tx("hardware.keyboard.vic20") }]
  };
}

const SPECTRUM_DISPLAY: DisplaySource = {
  kind: "crt",
  width: 256,
  height: 192,
  rasterWidth: 352,
  rasterHeight: 288,
  colours: tx("hardware.colours.spectrum"),
  attributes: tx("hardware.attributes.spectrum")
};
const KEYBOARD = tx("hardware.input.keyboard");
const BEEPER = tx("hardware.sound.beeper");
const TAPE_CHIP = tx("hardware.media.tape");
const SPECTRUM_KEYBOARD = [{ label: KEYBOARD, value: tx("hardware.keyboard.spectrum") }];
const SPECTRUM_TAPE: Medium = { text: tx("hardware.media.spectrumTape"), chip: TAPE_CHIP };
const BETA128_CHIP = tx("hardware.chip.beta128");

/** The TC2068 and TS2068: the TC2048 plus the EXROM, the chunk map, the AY and the cartridge */
function TIMEX_2068_SPECS(id: "tc2068" | "ts2068"): Overrides {
  const model = TIMEX_MODELS_INFO[id];
  return {
    rom: [
      { id, kb: 16, role: tx("hardware.rom.timexHome") },
      { id: `${id}-exrom`, kb: 8, role: tx("hardware.rom.timexExrom") }
    ],
    bankKb: 8,
    addressSpace: tx("hardware.addressSpace.timex2068"),
    timing: {
      perLine: model.tactsPerLine,
      linesPerFrame: model.linesPerFrame,
      perFrame: model.tactsPerFrame,
      note: model.ntsc ? tx("hardware.timing.timexNtsc") : tx("hardware.timing.timexPal")
    },
    sound: [BEEPER, tx("hardware.sound.ayTimex")],
    media: [SPECTRUM_TAPE, { text: tx("hardware.media.timexCartridge"), chip: tx("hardware.chip.cartridge") }],
    input: [...SPECTRUM_KEYBOARD, { label: tx("hardware.input.joysticks"), value: tx("hardware.joystick.timex2068") }]
  };
}

/** An HT-1080Z model's three ROMs: the BASIC, the extension, the character generator */
function ht1080zRoms(id: Ht1080zRomSetId): RomSource[] {
  const set = HT1080Z_ROM_SETS[id];
  return [
    { id: set.basic.name, kb: set.basic.size / 1024, role: tx("hardware.rom.htBasic") },
    { id: set.extension.name, kb: set.extension.size / 1024, role: tx("hardware.rom.htExtension") },
    { id: set.chargen.name, kb: set.chargen.size / 1024, role: tx("hardware.rom.characterSet") }
  ];
}

function tvcRoms(id: TvcRomSetId): RomSource[] {
  const set = TVC_ROM_SETS[id];
  return [
    { id: set.sysLow.name, kb: set.sysLow.size / 1024, role: tx("hardware.rom.tvcSys") },
    { id: set.sysHigh.name, kb: set.sysHigh.size / 1024, role: tx("hardware.rom.tvcSys") },
    { id: set.exth.name, kb: set.exth.size / 1024, role: tx("hardware.rom.tvcExth") }
  ];
}

function epRoms(id: EpRomSetId): RomSource[] {
  const set = EP_ROM_SETS[id];
  return [
    { id: set.exos.name, kb: set.exos.size / 1024, role: tx("hardware.rom.epExos") },
    { id: set.basic.name, kb: set.basic.size / 1024, role: tx("hardware.rom.epBasic") }
  ];
}

const ZX8081_BASE: SpecSource = {
  cpu: "Zilog Z80",
  clockHz: ZX8081_BASE_CLOCK_FREQUENCY,
  rom: [{ id: ZX81_ROM, kb: 8 }],
  ramKb: 16,
  display: {
    kind: "crt",
    width: 256,
    height: 192,
    rasterWidth: 352,
    rasterHeight: 288,
    colours: tx("hardware.colours.monochrome"),
    text: tx("hardware.text.zx81")
  },
  timing: { unit: "T-states", perFrame: ZX8081_TACTS_IN_FRAME_PAL },
  sound: [],
  media: [{ text: tx("hardware.media.zx81Tape"), chip: TAPE_CHIP }],
  input: [{ label: KEYBOARD, value: tx("hardware.keyboard.zx8081") }]
};
const ZX8081_NTSC: Overrides = {
  display: { rasterHeight: 240 },
  timing: { perFrame: ZX8081_TACTS_IN_FRAME_NTSC }
};

/**
 * The table, keyed by machine ID. `""` is the key of a machine without models.
 */
export const HARDWARE_SPECS: Readonly<Record<string, MachineSpecs>> = {
  [MI_SPECTRUM_48]: {
    // --- ZxSpectrum48WasmHost.ts, sp48.c, CommonScreenDevice.ZxSpectrum48*ScreenConfiguration
    base: {
      cpu: "Zilog Z80",
      clockHz: 3_500_000,
      rom: [{ id: "sp48", kb: 16 }],
      ramKb: 48,
      display: SPECTRUM_DISPLAY,
      timing: { unit: "T-states", perLine: 224, linesPerFrame: 312, perFrame: 69_888 },
      sound: [BEEPER],
      media: [SPECTRUM_TAPE],
      input: SPECTRUM_KEYBOARD
    },
    models: {
      ntsc: {
        clockHz: 3_527_500,
        display: { rasterHeight: 240 },
        timing: { linesPerFrame: 264, perFrame: 59_136 }
      }
    }
  },
  [MI_SPECTRUM_128]: {
    // --- ZxSpectrum128WasmHost.ts, sp128.c
    base: {
      cpu: "Zilog Z80",
      clockHz: 3_546_900,
      rom: [
        { id: "sp128-0", kb: 16, role: tx("hardware.rom.editor128") },
        { id: "sp128-1", kb: 16, role: tx("hardware.rom.basic48") }
      ],
      ramKb: 128,
      bankKb: 16,
      display: { ...SPECTRUM_DISPLAY, rasterHeight: 287 },
      timing: { unit: "T-states", perLine: 228, linesPerFrame: 311, perFrame: 70_908 },
      sound: [BEEPER, "AY-3-8912 PSG"],
      media: [SPECTRUM_TAPE],
      input: SPECTRUM_KEYBOARD
    },
    models: {
      // --- sp128Timings.ts (the Pentagon's timing from the Next FPGA's Pentagon mode)
      pentagon: {
        clockHz: 3_500_000,
        timing: {
          perLine: 224,
          linesPerFrame: 320,
          perFrame: 71_680,
          note: tx("hardware.timing.pentagon")
        },
        // --- The Beta 128 (`dev/plans/BETA128_TRDOS_PLAN.md`): it boots the user's own TR-DOS ROM
        media: [SPECTRUM_TAPE, { text: tx("hardware.media.pentagonBeta"), chip: BETA128_CHIP }]
      }
    }
  },
  [MI_TIMEX]: {
    // --- timexModels.ts, timex.c, zx-spectrum-scld.c (`dev/plans/TIMEX_SCORPION_PLAN.md` §8)
    base: {
      cpu: "Zilog Z80",
      clockHz: TIMEX_MODELS_INFO.tc2048.clockHz,
      rom: [{ id: "tc2048", kb: 16, role: tx("hardware.rom.tc2048") }],
      ramKb: 48,
      display: {
        ...SPECTRUM_DISPLAY,
        attributes: tx("hardware.attributes.timex"),
        otherSizes: tx("hardware.otherSizes.timex"),
        videoChip: "Timex SCLD"
      },
      timing: {
        unit: "T-states",
        perLine: TIMEX_MODELS_INFO.tc2048.tactsPerLine,
        linesPerFrame: TIMEX_MODELS_INFO.tc2048.linesPerFrame,
        perFrame: TIMEX_MODELS_INFO.tc2048.tactsPerFrame,
        note: tx("hardware.timing.timexPal")
      },
      sound: [BEEPER],
      media: [SPECTRUM_TAPE],
      input: [...SPECTRUM_KEYBOARD, { label: tx("hardware.input.joystick"), value: tx("hardware.joystick.timexKempston") }]
    },
    models: {
      tc2068: TIMEX_2068_SPECS("tc2068"),
      ts2068: {
        ...TIMEX_2068_SPECS("ts2068"),
        display: { rasterHeight: 240 }
      }
    }
  },
  [MI_SCORPION]: {
    // --- sp128Timings.ts (the Scorpion profile), sp128.c, ScorpionWasmV2Machine.ts (plan §8)
    base: {
      cpu: "Zilog Z80",
      clockHz: SP128_TIMINGS.scorpion.clockHz,
      rom: [
        { id: "scorpion-0", kb: 16, role: tx("hardware.rom.scorpionEditor") },
        { id: "scorpion-1", kb: 16, role: tx("hardware.rom.scorpionBasic") },
        { id: "scorpion-2", kb: 16, role: tx("hardware.rom.scorpionService") },
        { id: "scorpion-3", kb: 16, role: tx("hardware.rom.scorpionTrdos") }
      ],
      ramKb: 256,
      bankKb: 16,
      display: { ...SPECTRUM_DISPLAY, rasterHeight: 287 },
      timing: {
        unit: "T-states",
        perLine: SP128_TIMINGS.scorpion.tactsPerLine,
        linesPerFrame: SP128_TIMINGS.scorpion.linesPerFrame,
        perFrame: SP128_TIMINGS.scorpion.tactsPerFrame,
        note: tx("hardware.timing.scorpion")
      },
      sound: [BEEPER, "AY-3-8912 PSG"],
      media: [SPECTRUM_TAPE, { text: tx("hardware.media.scorpionBeta"), chip: BETA128_CHIP }],
      input: SPECTRUM_KEYBOARD
    }
  },
  [MI_SPECTRUM_3E]: {
    // --- ZxSpectrumP3eWasmHost.ts, spp3e.c
    base: {
      cpu: "Zilog Z80",
      clockHz: 3_546_900,
      rom: [0, 1, 2, 3].map((page) => ({ id: `spp3e-${page}`, kb: 16 })),
      ramKb: 128,
      bankKb: 16,
      display: { ...SPECTRUM_DISPLAY, rasterHeight: 287 },
      timing: { unit: "T-states", perLine: 228, linesPerFrame: 311, perFrame: 70_908 },
      sound: [BEEPER, "AY-3-8912 PSG"],
      media: [SPECTRUM_TAPE],
      input: SPECTRUM_KEYBOARD
    }
  },
  [MI_ZXNEXT]: {
    // --- ZxNextWasmHost.ts, ZxNextWasmV2Machine.ts (ROMs), zxnext.c (timing), nextMemoryLayout.ts
    base: {
      cpu: "Z80N",
      clockHz: 3_500_000,
      turbo: tx("hardware.turbo.next"),
      rom: [
        { id: "enNextZX", kb: 64, role: tx("hardware.rom.nextRoms") },
        { id: "enAltZX", kb: 32, role: tx("hardware.rom.alternative") },
        { id: "enNxtmmc", kb: 8, role: "DivMMC" },
        { id: "enNextMf", kb: 8, role: "Multiface" }
      ],
      ramKb: 1792,
      bankKb: 8,
      display: {
        kind: "crt",
        width: 256,
        height: 192,
        rasterWidth: 720,
        rasterHeight: 288,
        // --- The output buffer is in half-pixels (ZxNextWasmV2Machine's getAspectRatio); the paper in pixels
        pixelAspect: 0.5,
        paperPixelAspect: 1,
        rasterLabel: tx("hardware.raster.outputBuffer"),
        colours: tx("hardware.colours.next"),
        layers: tx("hardware.layers.next")
      },
      timing: {
        unit: "T-states",
        note: tx("hardware.timing.next")
      },
      sound: [BEEPER, "TurboSound (3 × AY)", tx("hardware.sound.nextDac")],
      media: [{ text: tx("hardware.media.sdCard"), chip: tx("hardware.chip.sdCard") }],
      input: [
        { label: KEYBOARD, value: tx("hardware.keyboard.next") },
        { label: tx("hardware.input.mouse"), value: "Kempston" },
        { label: tx("hardware.input.joysticks"), value: tx("hardware.joystick.nextPorts") }
      ]
    }
  },
  [MI_Z88]: {
    // --- z88MachineInfo.ts, z88-screen.c, z88-memory.c
    base: {
      cpu: "Zilog Z80",
      clockHz: Z88_BASE_CLOCK_FREQUENCY,
      rom: [],
      ramKb: 32,
      bankKb: 16,
      addressSpace: "4 MB",
      display: {
        kind: "lcd",
        width: 640,
        height: 64,
        rasterWidth: 640,
        rasterHeight: 64,
        colours: tx("hardware.colours.monochromeLcd"),
        attributes: tx("hardware.attributes.z88"),
        otherSizes: tx("hardware.otherSizes.z88")
      },
      timing: {
        unit: "T-states",
        perFrame: Z88_TACTS_IN_FRAME,
        displayHz: Z88_BASE_CLOCK_FREQUENCY / Z88_TACTS_IN_FRAME / Z88_UI_FRAME_FREQUENCY
      },
      sound: [BEEPER],
      media: [{ text: tx("hardware.media.z88Cards"), chip: tx("hardware.chip.z88Cards") }],
      input: []
    }
  },
  [MI_ZX81]: {
    base: ZX8081_BASE,
    models: { "zx81-16k-us": ZX8081_NTSC, "zx81-1k-us": ZX8081_NTSC }
  },
  [MI_HT1080Z]: {
    // --- ht1080zMachineInfo.ts, Ht1080zRoms.ts, wasm/ht1080z/ht1080z.c (`dev/plans/HT1080Z_PLAN.md`).
    // --- Series II is the base; the other models override what differs (§4.3).
    base: {
      cpu: "Zilog Z80",
      clockHz: HT1080Z_CLOCK_S12,
      rom: ht1080zRoms("s2"),
      ramKb: 16,
      display: {
        kind: "crt",
        width: 384,
        height: 192,
        rasterWidth: HT1080Z_SCREEN_WIDTH,
        rasterHeight: HT1080Z_SCREEN_HEIGHT,
        pixelAspect: HT1080Z_PIXEL_ASPECT,
        colours: tx("hardware.colours.monochrome"),
        text: tx("hardware.text.ht1080z")
      },
      timing: {
        unit: "T-states",
        perLine: HT1080Z_TACTS_PER_LINE,
        linesPerFrame: HT1080Z_LINES_PER_FRAME,
        perFrame: HT1080Z_TACTS_IN_FRAME,
        note: tx("hardware.timing.ht1080z")
      },
      sound: [BEEPER, tx("hardware.sound.ayHt1080z")],
      media: [{ text: tx("hardware.media.ht1080zTape"), chip: TAPE_CHIP }],
      input: [{ label: KEYBOARD, value: tx("hardware.keyboard.ht1080z") }]
    },
    models: {
      "ht1080z-s1": { rom: ht1080zRoms("s1") },
      "ht1080z-64": { rom: ht1080zRoms("s64"), clockHz: HT1080Z_CLOCK_64, ramKb: 48 },
      "ht1080z-s1-48k": { rom: ht1080zRoms("s1"), ramKb: 48 },
      "ht1080z-s2-48k": { ramKb: 48 }
    }
  },
  [MI_TVC]: {
    // --- tvcMachineInfo.ts, TvcRoms.ts, wasm/tvc/tvc.c (`dev/ai/videoton-tvc.md`)
    base: {
      cpu: "Zilog Z80",
      clockHz: TVC_CLOCK,
      rom: tvcRoms("12"),
      ramKb: 64,
      display: {
        kind: "crt",
        width: 512,
        height: 240,
        rasterWidth: TVC_SCREEN_WIDTH,
        rasterHeight: TVC_SCREEN_HEIGHT,
        pixelAspect: TVC_PIXEL_ASPECT,
        colours: tx("hardware.colours.tvc"),
        text: tx("hardware.text.tvc")
      },
      timing: {
        unit: "T-states",
        perLine: TVC_TACTS_PER_LINE,
        linesPerFrame: TVC_LINES_PER_FRAME,
        perFrame: TVC_TACTS_IN_FRAME,
        note: tx("hardware.timing.tvc")
      },
      sound: [tx("hardware.sound.tvc")],
      media: [{ text: tx("hardware.media.tvcTape"), chip: TAPE_CHIP }],
      input: [{ label: KEYBOARD, value: tx("hardware.keyboard.tvc") }]
    },
    // --- The 64K+: BASIC 2.2 (and four 16K video banks, which the sheet has no row for)
    models: { tvc64p: { rom: tvcRoms("22") } }
  },
  [MI_ENTERPRISE]: {
    // --- epMachineInfo.ts, EpRoms.ts, wasm/ep/ep.c
    base: {
      cpu: "Zilog Z80A",
      clockHz: EP_CLOCK,
      rom: epRoms("21"),
      ramKb: 128,
      display: {
        kind: "crt",
        // --- EXOS's text screen: 40 slots of 16 pixels, 28 rows of 9 lines
        width: 640,
        height: 252,
        rasterWidth: EP_SCREEN_WIDTH,
        rasterHeight: EP_SCREEN_HEIGHT,
        pixelAspect: EP_PIXEL_ASPECT,
        colours: tx("hardware.colours.enterprise"),
        text: tx("hardware.text.enterprise")
      },
      timing: {
        unit: "T-states",
        perLine: 256.22,
        linesPerFrame: 312,
        perFrame: EP_TACTS_IN_FRAME,
        note: tx("hardware.timing.enterprise")
      },
      sound: [tx("hardware.sound.enterprise")],
      media: [],
      input: [{ label: KEYBOARD, value: tx("hardware.keyboard.enterprise") }]
    },
    // --- The 64: EXOS 2.0 and IS-BASIC 2.0 in 64K (FCh-FFh, all of it video RAM)
    models: { ep64: { rom: epRoms("20"), ramKb: 64 } }
  },
  [MI_SAM_COUPE]: {
    // --- samMachineInfo.ts, SamRoms.ts, wasm/sam/sam.c
    base: {
      cpu: "Zilog Z80B",
      clockHz: SAM_CLOCK,
      rom: [
        {
          id: SAM_ROM_IMAGES[SAM_DEFAULT_ROM].name,
          kb: SAM_ROM_IMAGES[SAM_DEFAULT_ROM].size / 1024,
          role: tx("hardware.rom.sam")
        }
      ],
      ramKb: 512,
      bankKb: 16,
      addressSpace: tx("hardware.addressSpace.sam"),
      display: {
        kind: "crt",
        // --- The screen in mode 3's pixels (12 MHz); mode 4's are two of them
        width: 512,
        height: 192,
        rasterWidth: SAM_SCREEN_WIDTH,
        rasterHeight: SAM_SCREEN_HEIGHT,
        pixelAspect: SAM_PIXEL_ASPECT,
        colours: tx("hardware.colours.sam"),
        otherSizes: tx("hardware.otherSizes.sam"),
        videoChip: "ASIC"
      },
      timing: {
        unit: "T-states",
        perLine: SAM_TACTS_PER_LINE,
        linesPerFrame: SAM_LINES_PER_FRAME,
        perFrame: SAM_TACTS_IN_FRAME,
        note: tx("hardware.timing.sam")
      },
      sound: [BEEPER, tx("hardware.sound.sam")],
      media: [
        { text: tx("hardware.media.samTape"), chip: TAPE_CHIP },
        { text: tx("hardware.media.samDisks"), chip: tx("hardware.chip.floppyAB") }
      ],
      input: [
        { label: KEYBOARD, value: tx("hardware.keyboard.sam") },
        { label: tx("hardware.input.mouse"), value: "SAM Mouse" },
        { label: tx("hardware.input.joysticks"), value: tx("hardware.joystick.sam") },
        { label: tx("hardware.input.midi"), value: tx("hardware.midi.sam") }
      ]
    },
    // --- The 256K: pages 16-31 not fitted
    models: { sam256: { ramKb: 256 } }
  },
  [MI_C64]: {
    // --- c64MachineInfo.ts, c64Profiles.ts, wasm/c64/c64.c (`dev/plans/commodore/C64.md`); every model from its
    // --- profile (8b), the PAL C64 the base
    base: c64Sheet(C64_PROFILES[0]),
    models: Object.fromEntries(C64_PROFILES.slice(1).map((p) => [p.modelId, c64Sheet(p)]))
  },
  [MI_VIC20]: {
    // --- vic20MachineInfo.ts, vic20Profiles.ts, wasm/vic20/vic20.c (`dev/plans/commodore/VIC20.md`)
    base: vic20Sheet(VIC20_PROFILES[0]),
    models: Object.fromEntries(VIC20_PROFILES.slice(1).map((p) => [p.modelId, vic20Sheet(p)]))
  },
  [MI_SOUTHERN_CROSS]: {
    // --- scMachineInfo.ts, ScRoms.ts, wasm/sc/sc.c (the research pack
    // --- `dev/research/southern-cross/README.md`): no screen, six digits on the front panel (D13)
    base: {
      cpu: "Zilog Z80",
      clockHz: SC_CLOCK_FAST,
      rom: [{ id: SC_MONITOR_ROM.name, kb: SC_ROM_SIZE / 1024, role: tx("hardware.rom.scMonitor") }],
      ramKb: 8,
      display: {
        kind: "led",
        width: 6,
        height: 1,
        rasterWidth: 6,
        rasterHeight: 1,
        colours: tx("hardware.colours.redLed"),
        text: tx("hardware.text.southernCross")
      },
      timing: {
        unit: "T-states",
        perFrame: SC_TACTS_IN_FRAME,
        note: tx("hardware.timing.southernCross")
      },
      sound: [tx("hardware.sound.southernCross")],
      media: [],
      input: [{ label: tx("hardware.input.keypad"), value: tx("hardware.keyboard.southernCross") }]
    }
  },
  [MI_TEC1]: {
    // --- tec1MachineInfo.ts, Tec1Roms.ts, wasm/tec1/ (the research pack
    // --- `dev/research/tec-1/README.md`): no screen, six digits on the front panel; the TEC-1D the base
    base: tec1Sheet(TEC1_CLOCK_CRYSTAL, TEC1_MON1B2_ROM, 2, "hardware.keyboard.tec1b"),
    models: {
      tec1: tec1Sheet(1_000_000, TEC1_MON1_ROM, 2, "hardware.keyboard.tec1"),
      tec1b: tec1Sheet(TEC1_CLOCK_CRYSTAL, TEC1_MON1B_ROM, 2, "hardware.keyboard.tec1b"),
      tec1f: tec1Sheet(TEC1_CLOCK_1F, TEC1_SCM18_1F_ROM, 8, "hardware.keyboard.tec1b")
    }
  },
  [MI_TEC1G]: {
    // --- tec1gMachineInfo.ts, Tec1gRoms.ts, wasm/tec1g/ (`dev/plans/TEC1G_PLAN.md`, the research pack
    // --- `dev/research/tec-1g/README.md`): MON3 in a 32K chip with DIAGs, 32K RAM, six digits on the front panel
    base: {
      cpu: "Zilog Z80",
      clockHz: TEC1G_CLOCK_FAST,
      rom: [{ id: TEC1G_MON3_ROM.name, kb: TEC1G_MON3_ROM.size / 1024, role: tx("hardware.rom.tec1Monitor") }],
      ramKb: 32,
      display: {
        kind: "led",
        width: 6,
        height: 1,
        rasterWidth: 6,
        rasterHeight: 1,
        colours: tx("hardware.colours.redLed"),
        text: tx("hardware.text.tec1")
      },
      timing: { unit: "T-states", perFrame: tec1gTactsInFrame(TEC1G_CLOCK_FAST), note: tx("hardware.timing.tec1g") },
      sound: [tx("hardware.sound.tec1")],
      media: [],
      input: [{ label: tx("hardware.input.keypad"), value: tx("hardware.keyboard.tec1g") }]
    }
  },
  [MI_MBC2]: {
    // --- mbc2MachineInfo.ts, wasm/mbc2/ (`dev/plans/Z80_MBC2_PLAN.md`, the research pack `dev/research/z80-mbc2/README.md`):
    // --- no ROM, no video and no sound; the picture is the terminal's
    base: {
      cpu: "Zilog Z80",
      clockHz: MBC2_CLOCK_LOW,
      rom: [],
      ramKb: MBC2_RAM_KB,
      display: {
        kind: "terminal",
        width: TERMINAL_SCREEN_WIDTH,
        height: TERMINAL_SCREEN_HEIGHT,
        rasterWidth: TERMINAL_SCREEN_WIDTH,
        rasterHeight: TERMINAL_SCREEN_HEIGHT,
        colours: tx("hardware.colours.monochrome"),
        text: tx("hardware.text.mbc2")
      },
      timing: { unit: "T-states", perFrame: mbc2TactsInFrame(MBC2_CLOCK_LOW), note: tx("hardware.timing.mbc2") },
      sound: [],
      media: [],
      input: [{ label: tx("hardware.input.keyboard"), value: tx("hardware.keyboard.mbc2") }]
    }
  },
  [MI_RC2014]: {
    // --- rc2014Profiles.ts, wasm/rc2014/ (`dev/plans/RC2014_PLAN.md`, the research pack `dev/research/rc2014/README.md`): the
    // --- shipped monitor, or on the Zed Pro the user's ROM; no video and no sound; the picture is the terminal's
    base: {
      cpu: "Zilog Z80",
      clockHz: RC2014_CLOCK,
      rom: [RC2014_ROM],
      ramKb: RC2014_PROFILES[0].ramKb,
      display: {
        kind: "terminal",
        width: TERMINAL_SCREEN_WIDTH,
        height: TERMINAL_SCREEN_HEIGHT,
        rasterWidth: TERMINAL_SCREEN_WIDTH,
        rasterHeight: TERMINAL_SCREEN_HEIGHT,
        colours: tx("hardware.colours.monochrome"),
        text: tx("hardware.text.mbc2")
      },
      timing: { unit: "T-states", perFrame: RC2014_TACTS_IN_FRAME, note: tx("hardware.timing.mbc2") },
      sound: [],
      media: [],
      input: [{ label: tx("hardware.input.keyboard"), value: tx("hardware.keyboard.mbc2") }]
    },
    models: Object.fromEntries(
      RC2014_PROFILES.slice(1).map(({ modelId, ramKb, runsMonitor, compactFlash }) => [
        modelId,
        {
          ramKb,
          rom: runsMonitor ? [RC2014_ROM] : [],
          media: compactFlash ? [{ text: tx("hardware.media.compactFlash"), chip: tx("hardware.chip.compactFlash") }] : []
        }
      ])
    )
  },
  [MI_ZX80]: {
    base: {
      ...ZX8081_BASE,
      rom: [{ id: ZX80_ROM, kb: 4 }],
      media: [{ text: tx("hardware.media.zx80Tape"), chip: TAPE_CHIP }],
      display: { ...ZX8081_BASE.display, text: tx("hardware.text.zx80") }
    }
  }
};

const Z88_KEYBOARD_NAMES: Record<string, MessageKey> = {
  uk: "hardware.keyboard.layout.uk",
  de: "hardware.keyboard.layout.de",
  fr: "hardware.keyboard.layout.fr",
  es: "hardware.keyboard.layout.es",
  it: "hardware.keyboard.layout.it",
  dk: "hardware.keyboard.layout.dk",
  se: "hardware.keyboard.layout.se"
};

function romImage(rom: RomSource): RomImage {
  return rom.role === undefined ? { id: rom.id, kb: rom.kb } : { id: rom.id, kb: rom.kb, role: text(rom.role) };
}

/** Removes the optional fields the model lacks, so a spec compares equal to a literal */
function dropUndefined(obj: object): void {
  const record = obj as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (record[key] === undefined) delete record[key];
  }
}

/** A model's hardware facts, with everything the registry knows resolved in */
export type HardwareSpec = HardwareSpecEntry & {
  machineId: string;
  modelId?: string;
  standard: "PAL" | "NTSC" | "LCD" | "LED" | "VT100" | "PAL/NTSC";
  clockMultiplier: boolean;
  bankCount?: number;
};

/**
 * The hardware facts of a model.
 * @param machine The registry entry of the machine
 * @param modelId The (canonical) model ID; omitted for a machine without models
 * @returns undefined when the table has no entry for the machine
 */
export function getHardwareSpec(machine: MachineInfo, modelId?: string): HardwareSpec | undefined {
  const entry = HARDWARE_SPECS[machine.machineId];
  if (!entry) return undefined;
  const model = modelId ? machine.models?.find((m) => m.modelId === modelId) : undefined;
  if (modelId && !model) return undefined;
  const config = { ...(machine.config ?? {}), ...(model?.config ?? {}) };
  const over = (modelId && entry.models?.[modelId]) || {};

  const { display: _display, timing: _timing, ...rest } = over;
  const source: SpecSource = { ...entry.base, ...rest };
  const display: DisplaySource = { ...entry.base.display, ...over.display };
  const timing: TimingSource = { ...entry.base.timing, ...over.timing };
  const media: Medium[] = [...source.media];

  // --- Floppy drives (+3E)
  if (typeof config[MC_DISK_SUPPORT] === "number") {
    const drives = config[MC_DISK_SUPPORT];
    media.push(
      drives === 0
        ? { text: tx("hardware.media.noFloppy") }
        : drives === 1
          ? { text: tx("hardware.media.floppyA"), chip: tx("hardware.chip.floppyA") }
          : { text: tx("hardware.media.floppyAB"), chip: tx("hardware.chip.floppyAB") }
    );
  }

  // --- The texts in the current language
  const spec: HardwareSpecEntry = {
    cpu: source.cpu,
    clockHz: source.clockHz,
    turbo: text(source.turbo),
    rom: source.rom.map(romImage),
    ramKb: source.ramKb,
    bankKb: source.bankKb,
    addressSpace: text(source.addressSpace),
    display: {
      ...display,
      rasterLabel: text(display.rasterLabel),
      colours: text(display.colours),
      attributes: text(display.attributes),
      text: text(display.text),
      layers: text(display.layers),
      otherSizes: text(display.otherSizes)
    },
    timing: { ...timing, note: text(timing.note) },
    sound: source.sound.map((s) => text(s)),
    media: media.map((m) => text(m.text)),
    mediaChips: media.flatMap((m) => (m.chip === undefined ? [] : [text(m.chip)])),
    input: source.input.map((i) => ({ label: text(i.label), value: text(i.value) }))
  };
  dropUndefined(spec);
  dropUndefined(spec.display);
  dropUndefined(spec.timing);

  // --- RAM from the model configuration
  if (typeof config[MC_MEM_SIZE] === "number") spec.ramKb = config[MC_MEM_SIZE];
  if (typeof config[MC_Z88_INTRAM] === "number") spec.ramKb = (config[MC_Z88_INTRAM] + 1) * 16;

  // --- The ZX80 with the ZX81's 8K ROM
  if (config[MC_ZX80_ROM8K]) spec.rom = [{ id: ZX81_ROM, kb: 8 }];

  // --- The +2A/+3/+2E/+3E boots the model's ROM set (the +3E ROMs when the config does not say)
  if (machine.machineId === MI_SPECTRUM_3E) {
    const romId = getP3RomSet(config).romId;
    spec.rom = [0, 1, 2, 3].map((page) => ({ id: `${romId}-${page}`, kb: 16 }));
  }

  // --- The Z88's internal ROM sits in slot 0
  const slot0 = config[MC_Z88_SLOT0];
  if (slot0 && typeof slot0.file === "string") {
    spec.rom = [
      {
        id: slot0.file,
        kb: slot0.size,
        role: slot0.cardType === "ROM" ? "OZ" : t("hardware.rom.ozFlash", { cardType: slot0.cardType })
      }
    ];
  }
  if (machine.machineId === MI_Z88) {
    const layoutKey = Z88_KEYBOARD_NAMES[config[MC_Z88_KEYBOARD] ?? "uk"];
    const layout = layoutKey ? t(layoutKey) : String(config[MC_Z88_KEYBOARD]);
    spec.input = [{ label: t("hardware.input.keyboard"), value: t("hardware.keyboard.z88", { layout }) }];
  }

  const standard: HardwareSpec["standard"] =
    spec.display.kind === "lcd"
      ? "LCD"
      : spec.display.kind === "led"
        ? "LED"
        : spec.display.kind === "terminal"
        ? "VT100"
        : machine.machineId === MI_ZXNEXT
        ? "PAL/NTSC"
        : source.standard
        ? source.standard
        : config[MC_SCREEN_FREQ] === "ntsc"
          ? "NTSC"
          : "PAL";

  // --- Frames per second follow from the clock; a machine whose timing depends on its video mode
  // --- (the Next) has none
  const frameHz =
    spec.timing.frameHz ?? (spec.timing.perFrame ? spec.clockHz / spec.timing.perFrame : undefined);

  const banks = machine.features?.[MF_BANK];
  return {
    ...spec,
    machineId: machine.machineId,
    modelId: model?.modelId,
    standard,
    clockMultiplier: machine.features?.[MF_ALLOW_CLOCK_MULTIPLIER] !== false,
    // --- Only a model with paged memory (a bank size) has banks: the Timex machine declares the
    // --- 2068s' chunks, which the TC2048 lacks
    bankCount: typeof banks === "number" && spec.bankKb ? banks : undefined,
    timing: { ...spec.timing, frameHz }
  };
}
