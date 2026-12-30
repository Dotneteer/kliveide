import type { MachineUiRendererInfo } from "./info-types";

import { createZxSpectrum48Machine } from "@emu/machines/zxSpectrum48/ZxSpectrum48MachineFactory";
import { createZxSpectrum128Machine } from "@emu/machines/zxSpectrum128/ZxSpectrum128MachineFactory";
import { createZxSpectrumP3eMachine } from "@emu/machines/zxSpectrumP3e/ZxSpectrumP3eMachineFactory";
import { createZxNextMachine } from "@emu/machines/zxNext/ZxNextMachineFactory";
import { createZ88Machine } from "@emu/machines/z88/Z88MachineFactory";
import { createZx8081Machine } from "@emu/machines/zx8081/Zx8081MachineFactory";
import { createTimexMachine } from "@emu/machines/timex/TimexMachineFactory";
import { createScorpionMachine } from "@emu/machines/zxSpectrum128/ScorpionMachineFactory";
import { createHt1080zMachine } from "@emu/machines/ht1080z/Ht1080zMachineFactory";
import { createTvcMachine } from "@emu/machines/tvc/TvcMachineFactory";
import { createEpMachine } from "@emu/machines/enterprise/EpMachineFactory";
import { createSamMachine } from "@emu/machines/samcoupe/SamMachineFactory";
import { createC64Machine } from "@emu/machines/commodore/c64/C64MachineFactory";
import { createVic20Machine } from "@emu/machines/commodore/vic20/Vic20MachineFactory";
import { createScMachine } from "@emu/machines/southernCross/ScMachineFactory";
import { createTec1Machine } from "@emu/machines/tec1/Tec1MachineFactory";
import { createTec1gMachine } from "@emu/machines/tec1g/Tec1gMachineFactory";
import { createMbc2Machine } from "@emu/machines/mbc2/Mbc2MachineFactory";
import { createRc2014Machine } from "@emu/machines/rc2014/Rc2014MachineFactory";
import {
  MI_SPECTRUM_128,
  MI_SPECTRUM_48,
  MI_SPECTRUM_3E,
  MI_Z88,
  MI_ZXNEXT,
  MI_ZX80,
  MI_ZX81,
  MI_TIMEX,
  MI_SCORPION,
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

export const machineRendererRegistry: MachineUiRendererInfo[] = [
  {
    machineId: MI_SPECTRUM_48,
    factory: (_, model, config) => createZxSpectrum48Machine(model, config)
  },
  {
    machineId: MI_SPECTRUM_128,
    factory: (_, model, config) => createZxSpectrum128Machine(model, config)
  },
  {
    machineId: MI_TIMEX,
    factory: (_, model, config) => createTimexMachine(model, config)
  },
  {
    machineId: MI_SCORPION,
    factory: (_, model, config) => createScorpionMachine(model, config)
  },
  {
    machineId: MI_SPECTRUM_3E,
    factory: (_, model, config) => createZxSpectrumP3eMachine(model, config)
  },
  {
    machineId: MI_ZXNEXT,
    factory: (_, model, config, messenger) => createZxNextMachine(model, config, messenger)
  },
  {
    machineId: MI_Z88,
    factory: (_, model, config, messenger) => createZ88Machine(model, config, messenger)
  },
  {
    machineId: MI_ZX81,
    factory: (_, model, config, messenger) => createZx8081Machine(MI_ZX81, model, config, messenger)
  },
  {
    machineId: MI_ZX80,
    factory: (_, model, config, messenger) => createZx8081Machine(MI_ZX80, model, config, messenger)
  },
  {
    machineId: MI_HT1080Z,
    factory: (_, model, config, messenger) => createHt1080zMachine(model, config, messenger)
  },
  {
    machineId: MI_TVC,
    factory: (_, model, config, messenger) => createTvcMachine(model, config, messenger)
  },
  {
    machineId: MI_ENTERPRISE,
    factory: (_, model, config, messenger) => createEpMachine(model, config, messenger)
  },
  {
    machineId: MI_SAM_COUPE,
    factory: (_, model, config, messenger) => createSamMachine(model, config, messenger)
  },
  {
    machineId: MI_C64,
    factory: (_, model, config, messenger) => createC64Machine(model, config, messenger)
  },
  {
    machineId: MI_VIC20,
    factory: (_, model, config, messenger) => createVic20Machine(model, config, messenger)
  },
  {
    machineId: MI_SOUTHERN_CROSS,
    factory: (_, model, config, messenger) => createScMachine(model, config, messenger)
  },
  {
    machineId: MI_TEC1,
    factory: (_, model, config, messenger) => createTec1Machine(model, config, messenger)
  },
  {
    machineId: MI_TEC1G,
    factory: (_, model, config, messenger) => createTec1gMachine(model, config, messenger)
  },
  {
    machineId: MI_MBC2,
    factory: (_, model, config, messenger) => createMbc2Machine(model, config, messenger)
  },
  {
    machineId: MI_RC2014,
    factory: (_, model, config, messenger) => createRc2014Machine(model, config, messenger)
  }
];
