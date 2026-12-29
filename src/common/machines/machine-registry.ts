import type { CpuDescriptor, MachineConfigSet, MachineInfo, MachineModel, MachineWithModel } from "./info-types";

import {
  MI_SPECTRUM_48,
  MI_SPECTRUM_128,
  MI_Z88,
  MF_TAPE_SUPPORT,
  MF_MOUSE_SUPPORT,
  MF_JOYSTICK_SUPPORT,
  MF_INJECT_SUPPORT,
  MF_AUDIO_MIXER,
  MF_EXEC_HISTORY,
  MF_REVERSE_DEBUG,
  MF_PROFILE,
  MI_SPECTRUM_3E,
  MC_SCREEN_FREQ,
  MF_ROM,
  MF_BANK,
  MC_MEM_SIZE,
  MF_ULA,
  MF_BLINK,
  MF_PSG,
  MC_Z88_INTRAM,
  MC_Z88_INTROM,
  CT_CUSTOM_DISASSEMBLER,
  CT_DISASSEMBLER_VIEW,
  MC_Z88_KEYBOARD,
  MC_Z88_SLOT0,
  MI_ZXNEXT,
  MF_ALLOW_CLOCK_MULTIPLIER,
  MF_Z80,
  MF_M6502,
  CT_DISASSEMBLER,
  MF_ALLOW_SCAN_LINES,
  MI_ZX80,
  MI_ZX81,
  MI_TIMEX,
  MI_SCORPION,
  MI_HT1080Z,
  MC_HT_MODEL,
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
  MEDIA_C64_CARTRIDGE,
  MEDIA_VIC20_CARTRIDGE,
  MEDIA_DISK_A,
  MEDIA_DISK_B,
  MEDIA_DOCK,
  MEDIA_MICRODRIVE_1,
  MEDIA_MICRODRIVE_2,
  MEDIA_TAPE
} from "@common/structs/project-const";
import { Ht1080zChars, type Ht1080zCharSetId, ht1080zCharsFor, TvcChars, EpChars, PetsciiChars, SamChars, ScChars, Zx80Chars, Zx81Chars, ZxNextChars, ZxSpectrumChars } from "./char-codes";
import { SC_MODELS } from "@emu/machines/southernCross/scMachineInfo";
import { SC_FRONT_PANEL_ID } from "@emu/machines/southernCross/scFrontPanel";
import { TEC1_MODELS } from "@emu/machines/tec1/tec1MachineInfo";
import { TEC1_FRONT_PANEL_ID } from "@emu/machines/tec1/tec1FrontPanel";
import { tec1PortMapOf } from "@common/tec1/portMap";
import { TEC1G_MODELS } from "@emu/machines/tec1g/tec1gMachineInfo";
import { TEC1G_FRONT_PANEL_ID } from "@emu/machines/tec1g/tec1gFrontPanel";
import { TEC1G_PORT_MAP } from "@common/tec1g/portMap";
import { MBC2_MODELS } from "@emu/machines/mbc2/mbc2MachineInfo";
import { MBC2_PORT_MAP } from "@common/mbc2/portMap";
import { RC2014_MODELS, rc2014ProfileOf } from "@emu/machines/rc2014/rc2014Profiles";
import { rc2014PortMapOf } from "@common/rc2014/portMap";
import { DisassemblyOptions, MemorySection } from "@renderer/appIde/disassemblers/common-types";
import { Z80Disassembler } from "@renderer/appIde/disassemblers/z80-disassembler/z80-disassembler";
import { ZxSpectrum48CustomDisassembler } from "@renderer/appIde/disassemblers/z80-disassembler/zx-spectrum-48-disassembler";
import { nextZxOsDecoderFor } from "@renderer/appIde/disassemblers/z80-disassembler/nextzxos-disassembler";
import { ZxSpectrumNextCustomDisassembler } from "@renderer/appIde/disassemblers/z80-disassembler/zx-spectrum-next-disassembler";
import { Z88CustomDisassembler } from "@renderer/appIde/disassemblers/z80-disassembler/z88-custom.disassembler";
import { Zx80CustomDisassembler } from "@renderer/appIde/disassemblers/z80-disassembler/zx80-disassembler";
import { Zx81CustomDisassembler } from "@renderer/appIde/disassemblers/z80-disassembler/zx81-disassembler";
import { Ht1080zCustomDisassembler } from "@renderer/appIde/disassemblers/z80-disassembler/ht1080z-disassembler";
import { TvcCustomDisassembler } from "@renderer/appIde/disassemblers/z80-disassembler/tvc-disassembler";
import {
  plus3SyntaxDecoder,
  ZxSpectrum128EditorCustomDisassembler
} from "@renderer/appIde/disassemblers/z80-disassembler/zx-spectrum-128-editor-disassembler";
import {
  ChainedCustomDisassembler,
  gateOnRom,
  RomGatedCustomDisassembler,
  type CustomDisassemblerFactory,
  type CustomDisassemblyContext
} from "@renderer/appIde/disassemblers/z80-disassembler/rom-gated-disassembler";
import { ZX80_MODELS, ZX81_MODELS } from "@emu/machines/zx8081/zx8081MachineInfo";
import {
  IMPLICIT_NEXT_PROFILE_ID,
  NEW_PROJECT_NEXT_PROFILE_ID,
  NEXT_PROFILE_ALIASES,
  NEXT_PROFILE_IDS,
  nextModelDisplayName
} from "@emu/machines/zxNext/nextProfiles";
import { HT1080Z_MODELS } from "@emu/machines/ht1080z/ht1080zMachineInfo";
import { TVC_MODELS } from "@emu/machines/tvc/tvcMachineInfo";
import { EP_MODELS } from "@emu/machines/enterprise/epMachineInfo";
import { SAM_MODELS } from "@emu/machines/samcoupe/samMachineInfo";
import { C64_MODELS } from "@emu/machines/commodore/c64/c64Profiles";
import { VIC20_MODELS } from "@emu/machines/commodore/vic20/vic20Profiles";
import { M6502Disassembler } from "@renderer/appIde/disassemblers/m6502-disassembler/m6502-disassembler";
import {
  EpBasicCustomDisassembler,
  EpCustomDisassembler
} from "@renderer/appIde/disassemblers/z80-disassembler/ep-disassembler";
import { SamCustomDisassembler } from "@renderer/appIde/disassemblers/z80-disassembler/sam-disassembler";
import { PortCommentDisassembler } from "@renderer/appIde/disassemblers/z80-disassembler/port-comment-disassembler";
import { SC_PORT_MAP } from "@common/southernCross/portMap";
import { SCORPION_MODELS, SP128_MODELS } from "@emu/machines/zxSpectrum128/sp128Timings";
import { P3_MODELS } from "@emu/machines/zxSpectrumP3e/p3RomSets";
import { TIMEX_MODELS } from "@emu/machines/timex/timexModels";

/**
 * The Cambridge Z88 models. Their ids never change (saved projects refer to them) and they select no
 * backend: they follow `DEFAULT_Z88_IMPLEMENTATION`, WASM since Step 14 of
 * `dev/plans/CAMBRIDGE_Z88_WASM_MIGRATION_PLAN.md` ("Machine menu during the comparison period").
 */
const Z88_MODELS: MachineModel[] = [
  {
    // Default AMDF29F040B chip type for 512K image file, default 512K RAM for slot 0, default UK KB Layout
    modelId: "OZ50",
    displayName: "Cambridge Z88 (OZ v5.0B Int.)",
    config: {
      [MC_Z88_INTRAM]: 0x1f, // 512K
      [MC_Z88_INTROM]: "z88v50b",
      [MC_Z88_SLOT0]: {
        size: 512,
        cardType: "AMDF29F040B",
        file: "z88v50b"
      }
    }
  },
  {
    // Default AMDF29F040B chip type for 512K image file, default 512K RAM for slot 0, default UK KB Layout
    modelId: "OZ47",
    displayName: "Cambridge Z88 (OZ v4.7 Int.)",
    config: {
      [MC_Z88_INTRAM]: 0x1f, // 512K
      [MC_Z88_INTROM]: "z88v47",
      [MC_Z88_SLOT0]: {
        size: 512,
        cardType: "AMDF29F040B",
        file: "z88v47"
      }
    }
  },
  {
    // Default ROM type for 128K image file, default 128K RAM for slot 0, default UK KB Layout
    modelId: "OZ40",
    displayName: "Cambridge Z88 (OZ v4.0 UK)",
    config: {
      [MC_Z88_INTRAM]: 0x07, // 128K
      [MC_Z88_INTROM]: "z88ukv40",
      [MC_Z88_SLOT0]: {
        size: 128,
        cardType: "ROM",
        file: "z88ukv40"
      }
    }
  },
  {
    // Default ROM type for 128K image file, default 128K RAM for slot 0, default Swedish/Finish KB Layout
    modelId: "OZ40FI",
    displayName: "Cambridge Z88 (OZ v4.01 SE/FI)",
    config: {
      [MC_Z88_INTRAM]: 0x07, // 128K
      [MC_Z88_INTROM]: "z88fiv401",
      [MC_Z88_KEYBOARD]: "se",
      [MC_Z88_SLOT0]: {
        size: 128,
        cardType: "ROM",
        file: "z88fiv401"
      }
    }
  },
  {
    // Default ROM type for 128K image file, default 128K RAM for slot 0, default UK KB Layout
    modelId: "OZ30",
    displayName: "Cambridge Z88 (OZ v3.0 UK)",
    config: {
      [MC_Z88_INTRAM]: 0x01, // 32K
      [MC_Z88_INTROM]: "z88ukv30",
      [MC_Z88_SLOT0]: {
        size: 128,
        cardType: "ROM",
        file: "z88ukv30"
      }
    }
  },
  {
    // Default ROM type for 128K image file, default 128K RAM for slot 0, default Italian KB Layout
    modelId: "OZ323IT",
    displayName: "Cambridge Z88 (OZ v3.23 IT)",
    config: {
      [MC_Z88_INTRAM]: 0x01, // 32K
      [MC_Z88_INTROM]: "z88itv323",
      [MC_Z88_KEYBOARD]: "it",
      [MC_Z88_SLOT0]: {
        size: 128,
        cardType: "ROM",
        file: "z88itv323"
      }
    }
  },
  {
    // Default ROM type for 128K image file, default 128K RAM for slot 0, default French KB Layout
    modelId: "OZ326FR",
    displayName: "Cambridge Z88 (OZ v3.26 FR)",
    config: {
      [MC_Z88_INTRAM]: 0x01, // 32K
      [MC_Z88_INTROM]: "z88frv326",
      [MC_Z88_KEYBOARD]: "fr",
      [MC_Z88_SLOT0]: {
        size: 128,
        cardType: "ROM",
        file: "z88frv326"
      }
    }
  },
  {
    // Default ROM type for 128K image file, default 128K RAM for slot 0, default Spanish KB Layout
    modelId: "OZ319ES",
    displayName: "Cambridge Z88 (OZ v3.19 ES)",
    config: {
      [MC_Z88_INTRAM]: 0x01, // 32K
      [MC_Z88_INTROM]: "z88esv319",
      [MC_Z88_KEYBOARD]: "es",
      [MC_Z88_SLOT0]: {
        size: 128,
        cardType: "ROM",
        file: "z88esv319"
      }
    }
  },
  {
    // Default ROM type for 128K image file, default 128K RAM for slot 0, default Danish KB Layout
    modelId: "OZ321DK",
    displayName: "Cambridge Z88 (OZ v3.21 DK)",
    config: {
      [MC_Z88_INTRAM]: 0x01, // 32K
      [MC_Z88_INTROM]: "z88dkv321",
      [MC_Z88_KEYBOARD]: "dk",
      [MC_Z88_SLOT0]: {
        size: 128,
        cardType: "ROM",
        file: "z88dkv321"
      }
    }
  },
  {
    // Default ROM type for 128K image file, default 128K RAM for slot 0, default German KB Layout
    modelId: "OZ318DE",
    displayName: "Cambridge Z88 (OZ v3.18 DE)",
    config: {
      [MC_Z88_INTRAM]: 0x01, // 32K
      [MC_Z88_INTROM]: "z88dev318",
      [MC_Z88_KEYBOARD]: "de",
      [MC_Z88_SLOT0]: {
        size: 128,
        cardType: "ROM",
        file: "z88dev318"
      }
    }
  }
];

/**
 * The 48K BASIC ROM's report codes (`RST $08`) and calculator literals (`RST $28`), decoded only in
 * a ROM page that is a 48K BASIC ROM — which is what lets the 128K, +3 and Scorpion have it, their
 * other ROM pages being different programs (`dev/patterns/annotations.md`, "The Live Disassembly View").
 */
const spectrum48CustomDisassembler: CustomDisassemblerFactory = (context) =>
  gateOnRom(new ZxSpectrum48CustomDisassembler(), context, 0x4000);

/**
 * The 128K lists its 48K BASIC ROM with the 48K decoding and its editor ROM with the editor's (the
 * ROM 1 address after `RST $28`), each only in its own page. Without a context — a caller that knows
 * nothing of the paging — only the 48K decoding applies, to the ROM area, as before.
 */
const spectrum128CustomDisassembler: CustomDisassemblerFactory = (context) =>
  new ChainedCustomDisassembler([
    gateOnRom(new ZxSpectrum48CustomDisassembler(), context, 0x4000),
    new RomGatedCustomDisassembler(new ZxSpectrum128EditorCustomDisassembler(), (address) =>
      context ? !!context.inRomOfKind?.(address, "sp128-editor") : false
    )
  ]);

/**
 * The +2A/+3/+3E list their 48K BASIC ROM (ROM 3) with the 48K decoding and their editor ROM (ROM 0)
 * with the ROM 3 address after `RST $28`, and their syntax ROM (ROM 1) with that and the inline
 * addresses after `CALL $3F00` (ROM 2) and `CALL $3E80` (ROM 0), each only in its own page. Without a context only the 48K
 * decoding applies, to the ROM area, as before.
 */
const spectrumP3CustomDisassembler: CustomDisassemblerFactory = (context) =>
  new ChainedCustomDisassembler([
    gateOnRom(new ZxSpectrum48CustomDisassembler(), context, 0x4000),
    new RomGatedCustomDisassembler(
      new ZxSpectrum128EditorCustomDisassembler({ decodeErrorCalls: false, otherRom: "ROM 3" }),
      (address) => (context ? !!context.inRomOfKind?.(address, "plus3-editor") : false)
    ),
    new RomGatedCustomDisassembler(plus3SyntaxDecoder(), (address) =>
      context ? !!context.inRomOfKind?.(address, "plus3-syntax") : false
    )
  ]);

/**
 * The Next: its own opcodes everywhere, and its 48K BASIC ROM page (NextZXOS's ROM 3) with the 48K
 * decoding (report codes after `RST $08`, calculator literals after `RST $28`), only in that page; its
 * pages 0-2, the alternate ROM's pages, the DivMMC ROM and the Multiface ROM with the inline data after their restarts and calls,
 * each only in its own page.
 */
const nextCustomDisassembler: CustomDisassemblerFactory = (context) =>
  new ChainedCustomDisassembler([
    new ZxSpectrumNextCustomDisassembler(),
    new RomGatedCustomDisassembler(new ZxSpectrum48CustomDisassembler(), (address) =>
      context ? !!context.inRomOfKind?.(address, "next-basic") : false
    ),
    ...(["next-os0", "next-os1", "next-os2", "next-alt0", "next-alt1", "next-divmmc", "next-multiface"] as const).map(
      (kind) =>
        new RomGatedCustomDisassembler(nextZxOsDecoderFor(kind)!, (address) =>
          context ? !!context.inRomOfKind?.(address, kind) : false
        )
    )
  ]);

/** The ZX81 ROM's calculator, decoded only in the ZX81 ROM (also the ZX80's 8K upgrade, §4.7) */
const zx81CustomDisassembler: CustomDisassemblerFactory = (context) =>
  gateOnRom(new Zx81CustomDisassembler(), context, 0x2000);

/**
 * A ZX80 lists its own 4K ROM with the ZX80's decoding (the error code after `RST $08`; no
 * calculator) and the 8K upgrade, the ZX81's ROM, with the ZX81's. Without a context — a caller that
 * knows nothing of the paging — the machine's usual 4K ROM is assumed.
 */
const zx80CustomDisassembler: CustomDisassemblerFactory = (context) =>
  new ChainedCustomDisassembler([
    new RomGatedCustomDisassembler(new Zx81CustomDisassembler(), (address) =>
      context ? context.inDescribedRom(address) : false
    ),
    new RomGatedCustomDisassembler(new Zx80CustomDisassembler(), (address) =>
      context ? !!context.inZx80Rom?.(address) : (address & 0xffff) < 0x1000
    )
  ]);

/**
 * Every machine's `cpus` (`dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §3.1): an entry that does not
 * list them has one Z80 (the Next's a Z80N). `MF_Z80` and `MF_M6502` are derived from the first CPU, so no
 * entry sets them by hand and they cannot disagree.
 */
function withCpuDescriptors(machines: MachineInfo[]): MachineInfo[] {
  for (const machine of machines) {
    machine.cpus ??= [
      {
        kind: machine.machineId === MI_ZXNEXT ? "z80n" : "z80",
        label: "cpu",
        index: 0,
        addressSpace: "cpu"
      }
    ];
    machine.features = {
      ...machine.features,
      [MF_Z80]: machine.cpus[0].kind !== "m6502",
      [MF_M6502]: machine.cpus[0].kind === "m6502"
    };
  }
  return machines;
}

/** The CPUs of a machine (empty for an unknown machine) */
export function machineCpus(machineId: string): readonly CpuDescriptor[] {
  return machineRegistry.find((machine) => machine.machineId === machineId)?.cpus ?? [];
}

/**
 * The registry of available machine types with their available models
 */
export const machineRegistry: MachineInfo[] = withCpuDescriptors([
  {
    machineId: MI_SPECTRUM_48,
    displayName: "ZX Spectrum 48K",
    charSet: ZxSpectrumChars,
    features: {
      [MF_TAPE_SUPPORT]: true,
      [MF_INJECT_SUPPORT]: true,
      [MF_ULA]: true,
      // --- The shared execution-history recorder (EXECUTION_HISTORY_ALL_CORES_PLAN)
      [MF_EXEC_HISTORY]: true,
      [MF_AUDIO_MIXER]: true,
      // --- Passes the journal-replay determinism test (REVERSE_DEBUGGING_PLAN D19)
      [MF_REVERSE_DEBUG]: true,
      // --- Code coverage and the heat map (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md` D15)
      [MF_PROFILE]: true
    },
    models: [
      {
        modelId: "pal",
        displayName: "ZX Spectrum 48K",
        config: {
          [MC_SCREEN_FREQ]: "pal"
        }
      },
      {
        modelId: "ntsc",
        displayName: "ZX Spectrum 48K (NTSC)",
        config: {
          [MC_SCREEN_FREQ]: "ntsc"
        }
      },
      {
        modelId: "pal-16k",
        displayName: "ZX Spectrum 16K",
        config: {
          [MC_SCREEN_FREQ]: "pal",
          [MC_MEM_SIZE]: 16
        }
      }
    ],
    // --- The Interface 1's Microdrives (`MC_INTERFACE1`, MICRODRIVE_PLAN)
    mediaIds: [MEDIA_TAPE, MEDIA_MICRODRIVE_1, MEDIA_MICRODRIVE_2],
    toolInfo: {
      [CT_DISASSEMBLER]: (
        memorySections: MemorySection[],
        memoryContents: Uint8Array,
        partitionLabels?: string[],
        options?: DisassemblyOptions
      ) => new Z80Disassembler(memorySections, memoryContents, partitionLabels, options),
      [CT_CUSTOM_DISASSEMBLER]: spectrum48CustomDisassembler
    }
  },
  {
    machineId: MI_SPECTRUM_128,
    displayName: "ZX Spectrum 128K",
    charSet: ZxSpectrumChars,
    features: {
      [MF_TAPE_SUPPORT]: true,
      [MF_INJECT_SUPPORT]: true,
      [MF_ULA]: true,
      [MF_PSG]: true,
      [MF_ROM]: 2,
      [MF_BANK]: 8,
      // --- The shared execution-history recorder (EXECUTION_HISTORY_ALL_CORES_PLAN)
      [MF_EXEC_HISTORY]: true,
      [MF_AUDIO_MIXER]: true,
      // --- Passes the journal-replay determinism test (REVERSE_DEBUGGING_PLAN D19)
      [MF_REVERSE_DEBUG]: true,
      // --- Code coverage and the heat map (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md` D15)
      [MF_PROFILE]: true
    },
    // --- The disks are the Pentagon's Beta 128 (the model's `MC_DISK_SUPPORT`; the 128K has none)
    // --- ... and the 128K's Interface 1 Microdrives (`MC_INTERFACE1`, MICRODRIVE_PLAN)
    mediaIds: [MEDIA_TAPE, MEDIA_DISK_A, MEDIA_DISK_B, MEDIA_MICRODRIVE_1, MEDIA_MICRODRIVE_2],
    // --- The 128K and the Pentagon 128: one core, the timing is model config
    models: SP128_MODELS,
    toolInfo: {
      [CT_DISASSEMBLER]: (
        memorySections: MemorySection[],
        memoryContents: Uint8Array,
        partitionLabels?: string[],
        options?: DisassemblyOptions
      ) => new Z80Disassembler(memorySections, memoryContents, partitionLabels, options),
      [CT_CUSTOM_DISASSEMBLER]: spectrum128CustomDisassembler,
    }
  },
  {
    machineId: MI_SPECTRUM_3E,
    displayName: "ZX Spectrum +2A/+3/+2E/+3E",
    charSet: ZxSpectrumChars,
    features: {
      [MF_TAPE_SUPPORT]: true,
      [MF_INJECT_SUPPORT]: true,
      [MF_ULA]: true,
      [MF_PSG]: true,
      [MF_ROM]: 4,
      [MF_BANK]: 8,
      // --- The shared execution-history recorder (EXECUTION_HISTORY_ALL_CORES_PLAN)
      [MF_EXEC_HISTORY]: true,
      [MF_AUDIO_MIXER]: true,
      // --- Passes the journal-replay determinism test (REVERSE_DEBUGGING_PLAN D19)
      [MF_REVERSE_DEBUG]: true,
      // --- Code coverage and the heat map (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md` D15)
      [MF_PROFILE]: true
    },
    mediaIds: [MEDIA_TAPE, MEDIA_DISK_A, MEDIA_DISK_B],
    // --- +2A/+3 (Amstrad ROMs) and +2E/+3E (+3E ROMs): one core, the ROM set is model config
    models: P3_MODELS,
    toolInfo: {
      [CT_DISASSEMBLER]: (
        memorySections: MemorySection[],
        memoryContents: Uint8Array,
        partitionLabels?: string[],
        options?: DisassemblyOptions
      ) => new Z80Disassembler(memorySections, memoryContents, partitionLabels, options),
      [CT_CUSTOM_DISASSEMBLER]: spectrumP3CustomDisassembler,
    }
  },
  {
    machineId: MI_ZXNEXT,
    displayName: "ZX Spectrum Next",
    charSet: ZxNextChars,
    features: {
      // --- The 48K ROM's tape routines in ROM 3, through the Next's EAR input
      [MF_TAPE_SUPPORT]: true,
      // --- A Next build is delivered as a .nex file the machine loads itself; there is no
      // --- inject-into-memory path, so the Inject button is not offered for it.
      [MF_INJECT_SUPPORT]: false,
      [MF_ULA]: true,
      // --- The Next's Kempston mouse (the C64's paddles and 1351 also take the captured mouse).
      [MF_MOUSE_SUPPORT]: true,
      // --- ...and its joystick connectors.
      [MF_JOYSTICK_SUPPORT]: true,
      [MF_ROM]: 7,
      [MF_BANK]: 224,
      [MF_ALLOW_CLOCK_MULTIPLIER]: false,
      [MF_ALLOW_SCAN_LINES]: false,
      // --- The shared execution-history recorder (EXECUTION_HISTORY_VIEWER_PLAN)
      [MF_EXEC_HISTORY]: true,
      [MF_AUDIO_MIXER]: true,
      // --- Passes the journal-replay determinism test (REVERSE_DEBUGGING_PLAN D19)
      [MF_REVERSE_DEBUG]: true,
      // --- Code coverage and the heat map (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md` D15)
      [MF_PROFILE]: true
    },
    // --- One model per Next profile: a board and a core version (`dev/ai/zxnext-models.md` D1)
    models: NEXT_PROFILE_IDS.map((modelId) => ({ modelId, displayName: nextModelDisplayName(modelId), config: {} })),
    mediaIds: [MEDIA_TAPE],
    toolInfo: {
      [CT_DISASSEMBLER]: (
        memorySections: MemorySection[],
        memoryContents: Uint8Array,
        partitionLabels?: string[],
        options?: DisassemblyOptions
      ) => new Z80Disassembler(memorySections, memoryContents, partitionLabels, options),
      [CT_CUSTOM_DISASSEMBLER]: nextCustomDisassembler
    }
  },
  {
    // --- The Timex core (`dev/plans/TIMEX_SCORPION_PLAN.md`): the TC2048 (G9.4a), a 48K with Timex's
    // --- SCLD - the extra screen modes, port $FF, a Kempston port; the TC2068/TS2068 (G9.4b) add the
    // --- 8K chunk map (HOME/DOCK/EXROM partitions H0-H7, D0-D7, X0-X7), the AY and the cartridge.
    machineId: MI_TIMEX,
    displayName: "Timex TC2048/TC2068/TS2068",
    charSet: ZxSpectrumChars,
    features: {
      [MF_TAPE_SUPPORT]: true,
      [MF_INJECT_SUPPORT]: true,
      [MF_ULA]: true,
      [MF_JOYSTICK_SUPPORT]: true,
      [MF_PSG]: true,
      [MF_ROM]: 2,
      [MF_BANK]: 8,
      // --- The shared execution-history recorder (EXECUTION_HISTORY_ALL_CORES_PLAN)
      [MF_EXEC_HISTORY]: true,
      [MF_AUDIO_MIXER]: true,
      // --- Passes the journal-replay determinism test (REVERSE_DEBUGGING_PLAN D19)
      [MF_REVERSE_DEBUG]: true,
      // --- Code coverage and the heat map (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md` D15)
      [MF_PROFILE]: true
    },
    models: TIMEX_MODELS,
    // --- The DOCK is the 2068s' (their model config); the TC2048 has none
    mediaIds: [MEDIA_TAPE, MEDIA_DOCK],
    toolInfo: {
      [CT_DISASSEMBLER]: (
        memorySections: MemorySection[],
        memoryContents: Uint8Array,
        partitionLabels?: string[],
        options?: DisassemblyOptions
      ) => new Z80Disassembler(memorySections, memoryContents, partitionLabels, options),
      [CT_CUSTOM_DISASSEMBLER]: spectrum48CustomDisassembler
    }
  },
  {
    // --- The Scorpion ZS-256 (`dev/plans/TIMEX_SCORPION_PLAN.md` G9.4c): its own machine on the 128K
    // --- core - 256K in sixteen banks, $1FFD, four ROMs (R0-R3), the Beta 128 built in (P3)
    machineId: MI_SCORPION,
    displayName: "Scorpion ZS-256",
    charSet: ZxSpectrumChars,
    features: {
      [MF_TAPE_SUPPORT]: true,
      [MF_INJECT_SUPPORT]: true,
      [MF_ULA]: true,
      [MF_PSG]: true,
      [MF_ROM]: 4,
      [MF_BANK]: 16,
      // --- The shared execution-history recorder (EXECUTION_HISTORY_ALL_CORES_PLAN)
      [MF_EXEC_HISTORY]: true,
      [MF_AUDIO_MIXER]: true,
      // --- Passes the journal-replay determinism test (REVERSE_DEBUGGING_PLAN D19)
      [MF_REVERSE_DEBUG]: true,
      // --- Code coverage and the heat map (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md` D15)
      [MF_PROFILE]: true
    },
    mediaIds: [MEDIA_TAPE, MEDIA_DISK_A, MEDIA_DISK_B],
    models: SCORPION_MODELS,
    toolInfo: {
      [CT_DISASSEMBLER]: (
        memorySections: MemorySection[],
        memoryContents: Uint8Array,
        partitionLabels?: string[],
        options?: DisassemblyOptions
      ) => new Z80Disassembler(memorySections, memoryContents, partitionLabels, options),
      [CT_CUSTOM_DISASSEMBLER]: spectrum48CustomDisassembler,
    }
  },
  {
    machineId: MI_Z88,
    displayName: "Cambridge Z88",
    charSet: ZxSpectrumChars,
    features: {
      // --- No route to deliver IDE-built code: OZ owns the memory and its paging, so there is no
      // --- inject/run/debug flow (follow-up F4 of the Z88 WASM migration plan). Programs go on cards.
      [MF_INJECT_SUPPORT]: false,
      [MF_BANK]: 256,
      [MF_BLINK]: true,
      [MF_ALLOW_SCAN_LINES]: false,
      // --- The shared execution-history recorder (EXECUTION_HISTORY_ALL_CORES_PLAN)
      [MF_EXEC_HISTORY]: true,
      [MF_AUDIO_MIXER]: true,
      // --- Passes the journal-replay determinism test (REVERSE_DEBUGGING_PLAN D19)
      [MF_REVERSE_DEBUG]: true,
      // --- Code coverage and the heat map (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md` D15)
      [MF_PROFILE]: true
    },
    models: [...Z88_MODELS],
    toolInfo: {
      // --- Without a factory the disassembly view renders nothing: the panel takes its
      // --- disassembler from here and has no Z80 fallback of its own.
      [CT_DISASSEMBLER]: (
        memorySections: MemorySection[],
        memoryContents: Uint8Array,
        partitionLabels?: string[],
        options?: DisassemblyOptions
      ) => new Z80Disassembler(memorySections, memoryContents, partitionLabels, options),
      [CT_CUSTOM_DISASSEMBLER]: () => new Z88CustomDisassembler(),
      [CT_DISASSEMBLER_VIEW]: {
        showRamOption: false,
        showScreenOption: false
      }
    }
  },
  {
    machineId: MI_ZX81,
    displayName: "Sinclair ZX81",
    charSet: Zx81Chars,
    features: {
      [MF_TAPE_SUPPORT]: true,
      // --- Built code goes in as a 1 REM program and RUN (`dev/ai/zx8081.md`, "Machine code decisions", D4)
      [MF_INJECT_SUPPORT]: true,
      [MF_ALLOW_SCAN_LINES]: false,
      // --- The shared execution-history recorder (EXECUTION_HISTORY_ALL_CORES_PLAN)
      [MF_EXEC_HISTORY]: true,
      // --- Passes the journal-replay determinism test (REVERSE_DEBUGGING_PLAN D19)
      [MF_REVERSE_DEBUG]: true,
      // --- Code coverage and the heat map (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md` D15)
      [MF_PROFILE]: true
    },
    models: [...ZX81_MODELS],
    mediaIds: [MEDIA_TAPE],
    toolInfo: {
      [CT_DISASSEMBLER]: (
        memorySections: MemorySection[],
        memoryContents: Uint8Array,
        partitionLabels?: string[],
        options?: DisassemblyOptions
      ) => new Z80Disassembler(memorySections, memoryContents, partitionLabels, options),
      [CT_CUSTOM_DISASSEMBLER]: zx81CustomDisassembler,
      [CT_DISASSEMBLER_VIEW]: {
        showRamOption: false,
        showScreenOption: false
      }
    }
  },
  {
    machineId: MI_ZX80,
    displayName: "Sinclair ZX80",
    charSet: Zx80Chars,
    features: {
      [MF_TAPE_SUPPORT]: true,
      // --- As the ZX81's (`dev/ai/zx8081.md`, "Machine code decisions", D4)
      [MF_INJECT_SUPPORT]: true,
      [MF_ALLOW_SCAN_LINES]: false,
      // --- The shared execution-history recorder (EXECUTION_HISTORY_ALL_CORES_PLAN)
      [MF_EXEC_HISTORY]: true,
      // --- Passes the journal-replay determinism test (REVERSE_DEBUGGING_PLAN D19)
      [MF_REVERSE_DEBUG]: true,
      // --- Code coverage and the heat map (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md` D15)
      [MF_PROFILE]: true
    },
    models: [...ZX80_MODELS],
    mediaIds: [MEDIA_TAPE],
    toolInfo: {
      [CT_DISASSEMBLER]: (
        memorySections: MemorySection[],
        memoryContents: Uint8Array,
        partitionLabels?: string[],
        options?: DisassemblyOptions
      ) => new Z80Disassembler(memorySections, memoryContents, partitionLabels, options),
      [CT_CUSTOM_DISASSEMBLER]: zx80CustomDisassembler,
      [CT_DISASSEMBLER_VIEW]: {
        showRamOption: false,
        showScreenOption: false
      }
    }
  },
  {
    // --- `dev/plans/HT1080Z_PLAN.md`: Series I, Series II and the /64 (D1), Series I/II also with 48K.
    machineId: MI_HT1080Z,
    displayName: "HT-1080Z",
    charSet: Ht1080zChars,
    features: {
      // --- The AY-3-8910 at ports $1E/$1F, on the PSG panel (§10)
      [MF_PSG]: true,
      // --- .cas/.cmd/.bas tapes, real time or fast load (§9)
      [MF_TAPE_SUPPORT]: true,
      // --- Built code goes into RAM and starts, as SYSTEM would (`dev/plans/HT1080Z_CODE_INJECTION_PLAN.md`)
      [MF_INJECT_SUPPORT]: true,
      [MF_ALLOW_SCAN_LINES]: false,
      // --- The shared execution-history recorder (EXECUTION_HISTORY_ALL_CORES_PLAN)
      [MF_EXEC_HISTORY]: true,
      [MF_AUDIO_MIXER]: true,
      // --- Passes the journal-replay determinism test (REVERSE_DEBUGGING_PLAN D19)
      [MF_REVERSE_DEBUG]: true,
      // --- Code coverage and the heat map (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md` D15)
      [MF_PROFILE]: true
    },
    // --- Each model shows its own character ROM's glyphs in the memory panel and the BASIC listing
    models: HT1080Z_MODELS.map((model) => ({
      ...model,
      charSet: ht1080zCharsFor(model.config[MC_HT_MODEL] as Ht1080zCharSetId)
    })),
    mediaIds: [MEDIA_TAPE],
    toolInfo: {
      [CT_DISASSEMBLER]: (
        memorySections: MemorySection[],
        memoryContents: Uint8Array,
        partitionLabels?: string[],
        options?: DisassemblyOptions
      ) => new Z80Disassembler(memorySections, memoryContents, partitionLabels, options),
      // --- The ROM is never paged out: the decoder gates itself on the BASIC ROM's addresses
      [CT_CUSTOM_DISASSEMBLER]: () => new Ht1080zCustomDisassembler(),
      [CT_DISASSEMBLER_VIEW]: {
        showRamOption: false,
        showScreenOption: false
      }
    }
  },
  {
    // --- `dev/ai/videoton-tvc.md`, "Decisions": the 64K and the 64K+ (D2)
    machineId: MI_TVC,
    displayName: "Videoton TVC",
    charSet: TvcChars,
    features: {
      // --- .cas tapes, played in real time or with fast load, and SAVE back to .cas (§9)
      [MF_TAPE_SUPPORT]: true,
      // --- Run boots BASIC, puts the code above LOMEM and calls it with USR (`common/tvc/codePlacement.ts`)
      [MF_INJECT_SUPPORT]: true,
      [MF_ALLOW_SCAN_LINES]: false,
      // --- The shared execution-history recorder and the access profile
      [MF_EXEC_HISTORY]: true,
      [MF_AUDIO_MIXER]: true,
      [MF_PROFILE]: true,
      // --- Passes the journal-replay determinism test (REVERSE_DEBUGGING_PLAN D19)
      [MF_REVERSE_DEBUG]: true
    },
    models: TVC_MODELS,
    // --- The disks need the HBF card (`MC_TVC_HBF`); without it the drives hold nothing the ROM sees
    mediaIds: [MEDIA_TAPE, MEDIA_DISK_A, MEDIA_DISK_B],
    toolInfo: {
      [CT_DISASSEMBLER]: (
        memorySections: MemorySection[],
        memoryContents: Uint8Array,
        partitionLabels?: string[],
        options?: DisassemblyOptions
      ) => new Z80Disassembler(memorySections, memoryContents, partitionLabels, options),
      // --- RST 30h's function byte, in every program (the OS vectors it through RAM)
      [CT_CUSTOM_DISASSEMBLER]: () => new TvcCustomDisassembler(),
      [CT_DISASSEMBLER_VIEW]: {
        showRamOption: false,
        showScreenOption: false
      }
    }
  },
  {
    // --- The 128 and the 64 as models. The IDE's
    // --- surfaces arrive phase by phase: the picture (3), sound (4), keyboard and FILE: (5), the
    // --- debugger's partitions, history and profile (7), Run and tapes (8), EXDOS and disks (9).
    machineId: MI_ENTERPRISE,
    displayName: "Enterprise",
    // --- EXOS's own font (`char-codes.ts`): £ at 23h, accented letters and arrows below 20h
    charSet: EpChars,
    features: {
      // --- Run and Debug stage the program as an EXOS `$$APP` and LOAD it through Klive's FILE: device
      // --- (`common/enterprise/codePlacement.ts`)
      [MF_INJECT_SUPPORT]: true,
      // --- .tap (ep128emu, EPTE) and .wav tapes, played with a turbo, and SAVE to an ep128emu .tap (§9.3)
      [MF_TAPE_SUPPORT]: true,
      [MF_ALLOW_SCAN_LINES]: false,
      // --- The 256 segments DAVE pages: the memory panel's segment matrix (labels and groups from the machine)
      [MF_BANK]: 256,
      // --- The shared execution-history recorder and the access profile
      [MF_EXEC_HISTORY]: true,
      [MF_AUDIO_MIXER]: true,
      [MF_PROFILE]: true,
      // --- Passes the journal-replay determinism test (REVERSE_DEBUGGING_PLAN D19)
      [MF_REVERSE_DEBUG]: true
    },
    models: EP_MODELS,
    // --- The disks need the EXDOS card (`MC_EP_EXDOS`); without it the drives hold nothing the ROMs see
    mediaIds: [MEDIA_TAPE, MEDIA_DISK_A, MEDIA_DISK_B],
    toolInfo: {
      [CT_DISASSEMBLER]: (
        memorySections: MemorySection[],
        memoryContents: Uint8Array,
        partitionLabels?: string[],
        options?: DisassemblyOptions
      ) => new Z80Disassembler(memorySections, memoryContents, partitionLabels, options),
      // --- RST 30h's function byte: EXOS's call (`ep-disassembler.ts`), everywhere; RST 10h's byte:
      // --- IS-BASIC's far call, only in the ROM pages that hold IS-BASIC
      [CT_CUSTOM_DISASSEMBLER]: (context?: CustomDisassemblyContext) =>
        new ChainedCustomDisassembler([
          new EpCustomDisassembler(),
          new RomGatedCustomDisassembler(new EpBasicCustomDisassembler(), (address) =>
            context
              ? !!context.inRomOfKind?.(address, "ep-exos-basic") || !!context.inRomOfKind?.(address, "ep-basic")
              : false
          )
        ]),
      [CT_DISASSEMBLER_VIEW]: {
        showRamOption: false,
        showScreenOption: false
      }
    }
  },
  {
    // --- The 512K and the 256K as models, one WASM core
    machineId: MI_SAM_COUPE,
    displayName: "SAM Coupé",
    // --- Plain ASCII (`char-codes.ts`): the ROM's own font is not read yet
    charSet: SamChars,
    features: {
      // --- Run and Debug boot the program from a disk through Klive's loader (`samBootDisk.ts`, D7)
      [MF_INJECT_SUPPORT]: true,
      // --- Tapes through EAR/MIC (plan §9.4)
      [MF_TAPE_SUPPORT]: true,
      [MF_ALLOW_SCAN_LINES]: false,
      // --- The 32 internal pages: the memory panel's page matrix (labels and groups from the machine)
      [MF_BANK]: 32,
      // --- The shared execution-history recorder and the access profile
      [MF_EXEC_HISTORY]: true,
      [MF_AUDIO_MIXER]: true,
      [MF_PROFILE]: true,
      // --- Passes the journal-replay determinism test (REVERSE_DEBUGGING_PLAN D19)
      [MF_REVERSE_DEBUG]: true
    },
    models: SAM_MODELS,
    // --- Two internal drives (`MC_SAM_DRIVES`) and the tape
    mediaIds: [MEDIA_TAPE, MEDIA_DISK_A, MEDIA_DISK_B],
    toolInfo: {
      [CT_DISASSEMBLER]: (
        memorySections: MemorySection[],
        memoryContents: Uint8Array,
        partitionLabels?: string[],
        options?: DisassemblyOptions
      ) => new Z80Disassembler(memorySections, memoryContents, partitionLabels, options),
      // --- RST 8's code byte: an error or a DOS hook (`sam-disassembler.ts`), everywhere
      [CT_CUSTOM_DISASSEMBLER]: () => new SamCustomDisassembler(),
      [CT_DISASSEMBLER_VIEW]: {
        showRamOption: false,
        showScreenOption: false
      }
    }
  },
  {
    // --- `dev/plans/commodore/C64.md`: the Commodore 64 and its models (M1 shipped in Phase 8, D-7.1)
    machineId: MI_C64,
    displayName: "Commodore 64",
    // --- PETSCII, upper-case/graphics mode (`char-codes.ts`, step 7h)
    charSet: PetsciiChars,
    features: {
      // --- Run, Debug and Inject (COMMODORE_PLAN.md Phase 7b, `@common/commodore/codePlacement.ts`)
      [MF_INJECT_SUPPORT]: true,
      [MF_ALLOW_SCAN_LINES]: false,
      // --- The captured host mouse drives paddles and the 1351 in the control ports (C64.md §5)
      [MF_MOUSE_SUPPORT]: true,
      // --- The SID's three voices (`c64-audio.c`)
      [MF_AUDIO_MIXER]: true,
      [MF_JOYSTICK_SUPPORT]: true,
      // --- The 6502 execution history, the access profile and reverse debugging (Phase 7f)
      [MF_EXEC_HISTORY]: true,
      [MF_PROFILE]: true,
      [MF_REVERSE_DEBUG]: true
    },
    models: C64_MODELS,
    // --- The Datasette (`CbmTape.ts`, step 7m), drive 8's disk (`CbmDisks.ts`) and the cartridge (step 7n): the
    // --- controller attaches the media store's at every start
    mediaIds: [MEDIA_TAPE, MEDIA_DISK_A, MEDIA_C64_CARTRIDGE],
    // --- Drive 8's 6502 is the second CPU (DRIVE_1541.md D-6g5): its breakpoints are `drive8:` (step 7g)
    cpus: [
      { kind: "m6502", variant: "6510", label: "cpu", index: 0, addressSpace: "cpu" },
      { kind: "m6502", variant: "6502", label: "drive8", index: 1, addressSpace: "drive8" }
    ],
    toolInfo: {
      [CT_DISASSEMBLER]: (
        memorySections: MemorySection[],
        memoryContents: Uint8Array,
        partitionLabels?: string[],
        options?: DisassemblyOptions
      ) => new M6502Disassembler(memorySections, memoryContents, partitionLabels, options),
      [CT_DISASSEMBLER_VIEW]: {
        showRamOption: false,
        showScreenOption: false
      }
    }
  },
  {
    // --- `dev/plans/commodore/VIC20.md`: the VIC-20 and the VIC-1001, being built (step 9n takes `experimental` off).
    // --- Run comes with step 9k
    machineId: MI_VIC20,
    displayName: "VIC-20",
    experimental: true,
    charSet: PetsciiChars,
    features: {
      [MF_INJECT_SUPPORT]: false,
      [MF_ALLOW_SCAN_LINES]: false,
      // --- The control port's joystick, and its paddles, which the captured mouse turns
      [MF_JOYSTICK_SUPPORT]: true,
      [MF_MOUSE_SUPPORT]: true,
      // --- The VIC's three voices and its noise (`vic20-audio.c`)
      [MF_AUDIO_MIXER]: true,
      // --- The execution history, the access profile and reverse debugging (step 9j)
      [MF_EXEC_HISTORY]: true,
      [MF_PROFILE]: true,
      [MF_REVERSE_DEBUG]: true
    },
    models: VIC20_MODELS,
    // --- The Datasette, drive 8's disk and the cartridge; drive 8's 6502 is the second CPU, as on the C64
    mediaIds: [MEDIA_TAPE, MEDIA_DISK_A, MEDIA_VIC20_CARTRIDGE],
    cpus: [
      { kind: "m6502", variant: "6502", label: "cpu", index: 0, addressSpace: "cpu" },
      { kind: "m6502", variant: "6502", label: "drive8", index: 1, addressSpace: "drive8" }
    ],
    toolInfo: {
      [CT_DISASSEMBLER]: (
        memorySections: MemorySection[],
        memoryContents: Uint8Array,
        partitionLabels?: string[],
        options?: DisassemblyOptions
      ) => new M6502Disassembler(memorySections, memoryContents, partitionLabels, options),
      [CT_DISASSEMBLER_VIEW]: {
        showRamOption: false,
        showScreenOption: false
      }
    }
  },
  {
    // --- Board 3.3 with the 74C923 keypad encoder; a front panel
    // --- of seven-segment digits and a keypad instead of a screen.
    machineId: MI_SOUTHERN_CROSS,
    displayName: "Southern Cross",
    charSet: ScChars,
    frontPanel: SC_FRONT_PANEL_ID,
    features: {
      // --- Run and Debug press Fn 0 through the keypad (D11, `ScWasmHost.getCodeInjectionFlow`)
      [MF_INJECT_SUPPORT]: true,
      [MF_ALLOW_SCAN_LINES]: false,
      // --- The shared execution-history recorder and the access profile (`wasm/sc/sc.c`)
      [MF_EXEC_HISTORY]: true,
      [MF_PROFILE]: true,
      // --- The speaker's gain and tap (`sc-audio.c`, `SC_AUDIO_CHANNELS`)
      [MF_AUDIO_MIXER]: true,
      // --- Its whole state is the core's memory; every input is in the export contract (`exportContract.ts`)
      [MF_REVERSE_DEBUG]: true
    },
    models: SC_MODELS,
    toolInfo: {
      [CT_DISASSEMBLER]: (
        memorySections: MemorySection[],
        memoryContents: Uint8Array,
        partitionLabels?: string[],
        options?: DisassemblyOptions
      ) => new Z80Disassembler(memorySections, memoryContents, partitionLabels, options),
      // --- IN A,(n) and OUT (n),A name the board's port (`port-comment-disassembler.ts`, plan D12)
      [CT_CUSTOM_DISASSEMBLER]: () => new PortCommentDisassembler(SC_PORT_MAP),
      [CT_DISASSEMBLER_VIEW]: {
        showRamOption: false,
        showScreenOption: false
      }
    }
  },
  {
    // --- The Talking Electronics TEC-1 and its revisions to the TEC-1F; a front
    // --- panel of six digits and a keypad instead of a screen, as the Southern Cross's
    machineId: MI_TEC1,
    displayName: "TEC-1",
    charSet: ScChars,
    frontPanel: TEC1_FRONT_PANEL_ID,
    features: {
      // --- Run and Debug press GO through the keypad (D9, `Tec1WasmV2Machine.getCodeInjectionFlow`)
      [MF_INJECT_SUPPORT]: true,
      [MF_ALLOW_SCAN_LINES]: false,
      // --- The shared execution-history recorder and the access profile (`wasm/tec1/tec1.c`)
      [MF_EXEC_HISTORY]: true,
      [MF_PROFILE]: true,
      // --- The speaker's gain and tap (`tec1-audio.c`, `TEC1_AUDIO_CHANNELS`)
      [MF_AUDIO_MIXER]: true,
      // --- Its whole state is the core's memory; every input is in the export contract (`exportContract.ts`)
      [MF_REVERSE_DEBUG]: true
    },
    models: TEC1_MODELS,
    toolInfo: {
      [CT_DISASSEMBLER]: (
        memorySections: MemorySection[],
        memoryContents: Uint8Array,
        partitionLabels?: string[],
        options?: DisassemblyOptions
      ) => new Z80Disassembler(memorySections, memoryContents, partitionLabels, options),
      // --- IN A,(n) and OUT (n),A name the board's port (`port-comment-disassembler.ts`, plan D11); the model's
      // --- own map (07h or 0Fh) comes with milestone (f)
      // --- The model's port map: the first TEC-1 and the 1B decode A0-A2, so OUT (9),A is the digit latch there
      [CT_CUSTOM_DISASSEMBLER]: (context?: { modelId?: string }) => new PortCommentDisassembler(tec1PortMapOf(context?.modelId ?? "tec1d")),
      [CT_DISASSEMBLER_VIEW]: {
        showRamOption: false,
        showScreenOption: false
      }
    }
  },
  {
    // --- `dev/plans/TEC1G_PLAN.md`: the TEC-1G, the TEC-1's 2020s descendant (MON3, 64K, LCD, matrix keyboard); a
    // --- front panel as the TEC-1's
    machineId: MI_TEC1G,
    displayName: "TEC-1G",
    charSet: ScChars,
    frontPanel: TEC1G_FRONT_PANEL_ID,
    features: {
      // --- Run and Debug press the monitor's keys (D13, `Tec1gWasmV2Machine.getCodeInjectionFlow`)
      [MF_INJECT_SUPPORT]: true,
      [MF_ALLOW_SCAN_LINES]: false,
      // --- The shared execution-history recorder and the access profile (`wasm/tec1g/tec1g.c`)
      [MF_EXEC_HISTORY]: true,
      [MF_PROFILE]: true,
      // --- The speaker (`tec1g-audio.c`, `TEC1G_AUDIO_CHANNELS`)
      [MF_AUDIO_MIXER]: true,
      // --- Its whole state is the core's memory; every input is in the export contract (`exportContract.ts`)
      [MF_REVERSE_DEBUG]: true
    },
    models: TEC1G_MODELS,
    toolInfo: {
      [CT_DISASSEMBLER]: (
        memorySections: MemorySection[],
        memoryContents: Uint8Array,
        partitionLabels?: string[],
        options?: DisassemblyOptions
      ) => new Z80Disassembler(memorySections, memoryContents, partitionLabels, options),
      // --- IN A,(n) and OUT (n),A name the board's port with MON3's names (`common/tec1g/portMap.ts`)
      [CT_CUSTOM_DISASSEMBLER]: () => new PortCommentDisassembler(TEC1G_PORT_MAP),
      [CT_DISASSEMBLER_VIEW]: {
        showRamOption: false,
        showScreenOption: false
      }
    }
  },
  {
    // --- `dev/plans/Z80_MBC2_PLAN.md`: the Z80-MBC2, a Z80 with 128K RAM and no ROM, whose I/O is a microcontroller's
    // --- firmware; its screen is a serial terminal
    machineId: MI_MBC2,
    displayName: "Z80-MBC2",
    charSet: ScChars,
    features: {
      [MF_ALLOW_SCAN_LINES]: false,
      [MF_INJECT_SUPPORT]: true,
      // --- The shared execution-history recorder and the access profile (`wasm/mbc2/mbc2.c`)
      [MF_EXEC_HISTORY]: true,
      [MF_PROFILE]: true,
      // --- Its whole state is the core's memory; every input is in the export contract (`exportContract.ts`)
      [MF_REVERSE_DEBUG]: true
    },
    models: MBC2_MODELS,
    toolInfo: {
      [CT_DISASSEMBLER]: (
        memorySections: MemorySection[],
        memoryContents: Uint8Array,
        partitionLabels?: string[],
        options?: DisassemblyOptions
      ) => new Z80Disassembler(memorySections, memoryContents, partitionLabels, options),
      // --- IN A,(n) and OUT (n),A name the port, and a STORE after LD A,n the IOS operation
      [CT_CUSTOM_DISASSEMBLER]: () => new PortCommentDisassembler(MBC2_PORT_MAP),
      [CT_DISASSEMBLER_VIEW]: {
        showRamOption: false,
        showScreenOption: false
      }
    }
  },
  {
    // --- `dev/plans/RC2014_PLAN.md`: the RC2014, a Z80 on a backplane with plug-in modules; a model is a kit. Its screen is
    // --- a serial terminal
    machineId: MI_RC2014,
    displayName: "RC2014",
    charSet: ScChars,
    features: {
      [MF_ALLOW_SCAN_LINES]: false,
      [MF_INJECT_SUPPORT]: true,
      // --- The shared execution-history recorder and the access profile (`wasm/rc2014/rc2014.c`)
      [MF_EXEC_HISTORY]: true,
      [MF_PROFILE]: true,
      // --- The sound module, when it is plugged in (`rc2014-sound.c`)
      [MF_AUDIO_MIXER]: true,
      // --- Its whole state is the core's memory; every input is in the export contract (`exportContract.ts`)
      [MF_REVERSE_DEBUG]: true
    },
    models: RC2014_MODELS,
    toolInfo: {
      [CT_DISASSEMBLER]: (
        memorySections: MemorySection[],
        memoryContents: Uint8Array,
        partitionLabels?: string[],
        options?: DisassemblyOptions
      ) => new Z80Disassembler(memorySections, memoryContents, partitionLabels, options),
      // --- IN A,(n) and OUT (n),A name the register, and a control byte loaded into A its settings
      // --- The disassembly does not know which modules are plugged in beside the kit's
      [CT_CUSTOM_DISASSEMBLER]: (context?: CustomDisassemblyContext) =>
        new PortCommentDisassembler(rc2014PortMapOf(rc2014ProfileOf(context?.modelId), { digitalIo: true, rtc: true, sound: "rev5" })),
      [CT_DISASSEMBLER_VIEW]: {
        showRamOption: false,
        showScreenOption: false
      }
    }
  }
]);

/**
 * The machines a new project can target: every machine, the experimental ones (`MachineInfo.experimental`)
 * marked as such by the dialog (`dev/plans/commodore/IDE_INTEGRATION.md` §9, D-7.1)
 * @param registry The machine registry
 */
export function projectMachines(registry: readonly MachineInfo[]): MachineInfo[] {
  return [...registry];
}

/**
 * Gets the name of the specified machine
 * @param machineId Machine ID to get
 * @param modelId Model ID to get
 * @returns Model name
 */
export function getMachineName(machineId: string, modelId?: string): string {
  const machine = machineRegistry.find((m) => m.machineId === machineId);
  if (!machine) {
    return "";
  }
  if (!modelId) {
    return machine.displayName;
  }
  const resolvedId = resolveModelId(machineId, modelId);
  const model = machine.models?.find((m) => m.modelId === resolvedId);
  return model?.displayName ?? "";
}

/**
 * Model ids that are gone, and the model each one now means, by machine. A saved project or the last
 * session can still name one; `resolveModelId` maps it before the registry is searched.
 *
 * The Cambridge Z88's "WASM preview" twins (`<id>-wasm`, Steps 9-13 of
 * `dev/plans/CAMBRIDGE_Z88_WASM_MIGRATION_PLAN.md`) became the originals when WASM became the default,
 * and its "TypeScript" twins (`<id>-ts`) went with the TypeScript emulation
 * (`dev/plans/CAMBRIDGE_Z88_TYPESCRIPT_REMOVAL_PLAN.md`). A leftover `z88Implementation` key in a saved
 * configuration is ignored.
 *
 * The ZX Spectrum Next's "compatibility" model selected the TypeScript emulator, which was removed
 * once the WASM core reached parity (`dev/plans/ZX_SPECTRUM_NEXT_TYPESCRIPT_REMOVAL_PLAN.md`, D4), and
 * "standard" was its one model before each Next model became a profile (a board and a core version,
 * `dev/ai/zxnext-models.md` D1). Both open on the model they were made with, KS2 with
 * core 3.02.01.
 */
export const modelIdAliases: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  [MI_Z88]: Object.fromEntries(
    Z88_MODELS.flatMap((m) => [
      [`${m.modelId}-wasm`, m.modelId],
      [`${m.modelId}-ts`, m.modelId]
    ])
  ),
  [MI_ZXNEXT]: NEXT_PROFILE_ALIASES
};

/**
 * The model a reference *without* a model id means, for machines that gained models after projects,
 * favourites and state files had already saved them without one. The ZX Spectrum 128K had no models
 * until the Pentagon 128 became its second one (`dev/plans/PENTAGON_128_PLAN.md`, P1).
 */
export const implicitModelIds: Readonly<Record<string, string>> = {
  [MI_SPECTRUM_128]: "sp128",
  // --- The Timex machine and the Scorpion: a model-less reference (`newp timex`) means the first model
  [MI_TIMEX]: "tc2048",
  [MI_SCORPION]: "zs256",
  // --- The ZX Spectrum Next gained models when its core versions did: a model-less reference means
  // --- the model every earlier Klive emulated
  [MI_ZXNEXT]: IMPLICIT_NEXT_PROFILE_ID
};

/**
 * The model a new project starts on when nothing else picks one (no running model of the type, no
 * favourite), for machines whose newest model is not their first. The Next's first model is the one
 * old projects mean; new work starts on the newest core (`dev/ai/zxnext-models.md` D7).
 */
export const newProjectModelIds: Readonly<Record<string, string>> = {
  [MI_ZXNEXT]: NEW_PROJECT_NEXT_PROFILE_ID
};

/** The model a new project of a machine starts on: `newProjectModelIds`, else its first model */
export function newProjectModelOf(machineId: string): string | undefined {
  const models = machineRegistry.find((m) => m.machineId === machineId)?.models;
  const preferred = newProjectModelIds[machineId];
  return models?.some((m) => m.modelId === preferred) ? preferred : models?.[0]?.modelId;
}

/** The machine a session starts on when the saved one cannot be used */
export const FALLBACK_SESSION_MACHINE = { machineId: "sp48", modelId: "pal" } as const;

/**
 * The machine the last session saved, made into one the registry has. Settings can name a machine
 * without a model (a save made while the store had none) or a model the machine does not have; the
 * startup used to put the ZX Spectrum's "pal" there, so a C64 saved without its model failed to start,
 * and with it everything after it in the startup. Now a missing or unknown model is the machine's
 * new-project model, and the saved configuration, which belonged to another model, is dropped. An
 * unknown machine is the ZX Spectrum 48K.
 * @param machineId The saved machine id
 * @param modelId The saved model id
 * @param config The saved machine configuration
 */
export function resolveSavedMachine(
  machineId: string | undefined,
  modelId: string | undefined,
  config: MachineConfigSet | undefined
): { machineId: string; modelId: string | undefined; config: MachineConfigSet | undefined } {
  const machine = machineId ? machineRegistry.find((m) => m.machineId === machineId) : undefined;
  if (!machine) {
    return { ...FALLBACK_SESSION_MACHINE, config: undefined };
  }
  const resolved = resolveModelId(machine.machineId, modelId);
  if (!machine.models?.length) {
    return { machineId: machine.machineId, modelId: resolved, config };
  }
  if (resolved && machine.models.some((m) => m.modelId === resolved)) {
    return { machineId: machine.machineId, modelId: resolved, config };
  }
  const fallbackModel = newProjectModelOf(machine.machineId);
  return {
    machineId: machine.machineId,
    modelId: fallbackModel,
    config: getModelConfig(machine.machineId, fallbackModel)
  };
}

/**
 * The model a model id means now: its alias target, or the id itself; for a missing id, the model a
 * model-less reference means (`implicitModelIds`), if the machine has one
 * @param machineId The machine
 * @param modelId The model id, as saved
 */
export function resolveModelId(machineId: string, modelId: string): string;
export function resolveModelId(machineId: string, modelId: string | undefined): string | undefined;
export function resolveModelId(machineId: string, modelId: string | undefined): string | undefined {
  return modelId === undefined
    ? implicitModelIds[machineId]
    : (modelIdAliases[machineId]?.[modelId] ?? modelId);
}

/**
 * Gets all available machine models
 * @returns
 */
export function getAllMachineModels(): MachineWithModel[] {
  const result: MachineWithModel[] = [];
  for (const machine of machineRegistry) {
    if (machine.models) {
      result.push(
        ...machine.models.map((m) => ({
          ...m,
          machineId: machine.machineId
        }))
      );
    } else {
      result.push({
        machineId: machine.machineId,
        displayName: machine.displayName
      });
    }
  }
  return result;
}

/**
 * Gets the configuration of the specified machine
 *
 * The result is a copy: callers build new configurations from it (the LCD menu sets the screen size,
 * a new project stores it), and before this was a copy, such a change was written into the registry
 * itself and stayed with the model. The copy is shallow; do not modify nested values (such as a slot
 * state) in place.
 * @param machineId Machine ID
 * @param modelId Model ID
 * @returns A copy of the machine configuration
 */
export function getModelConfig(machineId: string, modelId?: string): MachineConfigSet | undefined {
  const machine = machineRegistry.find((m) => m.machineId === machineId);
  if (!machine) {
    return undefined;
  }
  const config = modelId ? machine.models?.find((m) => m.modelId === modelId)?.config : machine.config;
  return config ? { ...config } : undefined;
}
