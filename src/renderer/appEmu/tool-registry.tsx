import {
  MI_C64,
  MI_VIC20,
  MI_MBC2,
  MI_RC2014,
  MI_HT1080Z,
  MI_TVC,
  MI_SAM_COUPE,
  MI_SCORPION,
  MI_SPECTRUM_128,
  MI_SPECTRUM_3E,
  MI_SPECTRUM_48,
  MI_TIMEX,
  MI_Z88,
  MI_ZXNEXT
} from "@common/machines/constants";
import { SETTING_EMU_SHOW_MEDIA_INFO, SETTING_EMU_SHOW_NEXT_LAYERS } from "@common/settings/setting-const";
import { ReactNode } from "react";
import { Z88ToolArea } from "./machines/Z88ToolArea";
import { SpectrumMediaToolArea } from "./machines/SpectrumMediaToolArea";
import { Mbc2BoardStrip } from "./machines/Mbc2BoardStrip";
import { Rc2014BoardStrip } from "./machines/Rc2014BoardStrip";
import { NextLayersToolArea } from "./machines/NextLayersToolArea";
import { IAnyMachine } from "@renderer/abstractions/IAnyMachine";

export type EmuToolInfo = {
  machineId: string;
  toolFactory: (machine: IAnyMachine) => ReactNode;
  /**
   * A boolean global setting that switches the strip on and off. A strip without one is always
   * shown (the Z88's slot cards).
   */
  visibilitySetting?: string;
};

const spectrumMediaTool = (machineId: string): EmuToolInfo => ({
  machineId,
  toolFactory: () => <SpectrumMediaToolArea />,
  visibilitySetting: SETTING_EMU_SHOW_MEDIA_INFO
});

// --- Registry of machine-specific tools
export const machineEmuToolRegistry: EmuToolInfo[] = [
  {
    machineId: MI_Z88,
    toolFactory: (_machine: IAnyMachine) => {
      return <Z88ToolArea />;
    }
  },
  spectrumMediaTool(MI_SPECTRUM_48),
  spectrumMediaTool(MI_SPECTRUM_128),
  spectrumMediaTool(MI_SPECTRUM_3E),
  spectrumMediaTool(MI_TIMEX),
  spectrumMediaTool(MI_SCORPION),
  // --- The HT-1080Z's tape: the same strip, with no disk drives (`dev/plans/HT1080Z_PLAN.md` §11)
  spectrumMediaTool(MI_HT1080Z),
  // --- The Videoton TVC's tape (`dev/ai/videoton-tvc.md`, "Tape, disks and files")
  spectrumMediaTool(MI_TVC),
  // --- The SAM Coupé's tape and its internal drives
  spectrumMediaTool(MI_SAM_COUPE),
  // --- The C64's drive 8 with its motor, LED and track (`dev/plans/commodore/IDE_INTEGRATION.md` step 7k)
  spectrumMediaTool(MI_C64),
  // --- The VIC-20's, the same drive (`dev/plans/commodore/VIC20.md` step 9h)
  spectrumMediaTool(MI_VIC20),
  // --- The Z80-MBC2's lights and its two buttons, always shown, and its port expander's pins (`dev/plans/Z80_MBC2_PLAN.md` §3.8)
  {
    machineId: MI_MBC2,
    toolFactory: (machine: IAnyMachine) => <Mbc2BoardStrip machine={machine} />
  },
  // --- The RC2014's lights and RESET, and its Digital I/O module (`dev/plans/RC2014_PLAN.md` §3.8)
  {
    machineId: MI_RC2014,
    toolFactory: (machine: IAnyMachine) => <Rc2014BoardStrip machine={machine} />
  },
  // --- The ZX Spectrum Next's Layers strip (`dev/plans/LAYER_COMPOSITION_PLAN.md` §4.5); off by default (Q3)
  {
    machineId: MI_ZXNEXT,
    toolFactory: (machine: IAnyMachine) => <NextLayersToolArea machine={machine} />,
    visibilitySetting: SETTING_EMU_SHOW_NEXT_LAYERS
  }
];
