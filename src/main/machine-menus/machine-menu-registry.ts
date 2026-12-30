import { c64DiskMenuRenderer, vic20DiskMenuRenderer } from "./cbm-disk-menus";
import type { MachineMenuInfo, MachineMenuRenderer } from "@common/machines/info-types";

import {
  MI_SPECTRUM_128,
  MI_SPECTRUM_3E,
  MI_SPECTRUM_48,
  MI_Z88,
  MI_ZX80,
  MI_ZX81,
  MI_ZXNEXT,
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
} from "@common/machines/constants";
import { zx8081TapeMenuRenderer } from "./zx8081-menus";
import { tapeMenuRenderer, spectrumIdeRenderer, diskMenuRenderer, ulaHardwareRenderer } from "./zx-specrum-menus";
import { z88ResetRenderer } from "./z88-menus";
import { ht1080zHardwareRenderer, ht1080zTapeMenuRenderer } from "./ht1080z-menus";
import { tvcDiskMenuRenderer, tvcTapeMenuRenderer } from "./tvc-menus";
import { epDiskMenuRenderer, epHardwareRenderer } from "./ep-menus";
import { epTapeMenuRenderer } from "./ep-tape-menus";
import { c64InputMenuRenderer, c64SoundRenderer } from "./c64-menus";
import { c64TapeMenuRenderer, vic20TapeMenuRenderer } from "./cbm-tape-menus";
import { c64CartridgeMenuRenderer } from "./c64-cart-menus";
import { vic20CartridgeMenuRenderer } from "./vic20-cart-menus";
import { vic20InputMenuRenderer } from "./vic20-menus";
import { samDiskMenuRenderer, samHardwareRenderer, samTapeMenuRenderer } from "./sam-menus";
import { scHardwareRenderer } from "./sc-menus";
import { tec1HardwareRenderer } from "./tec1-menus";
import { tec1gHardwareRenderer } from "./tec1g-menus";
import { mbc2HardwareRenderer } from "./mbc2-menus";
import { rc2014HardwareRenderer } from "./rc2014-menus";
import {
  hotkeyMenuRenderer,
  soundOutputMenuRenderer,
  nextDebugMenuRenderer,
  nextViewsMenuRenderer,
  sdCardMenuRenderer,
  setupZxSpectrumNext
} from "./zx-next-menus";
import { joystickMenuRenderer } from "./zx-next-input-menus";
import { mouseMenuRenderer } from "./mouse-menus";
import { rzxMenuRenderer } from "./rzx-menus";
import { timexDockMenuRenderer, timexJoystickMenuRenderer } from "./timex-menus";
import { divMmcMenuRenderer } from "./divmmc-menus";
import { interfacesMenuRenderer } from "./interface1-menus";

/** Renders the items of several renderers, one after the other */
function combine(...renderers: MachineMenuRenderer[]): MachineMenuRenderer {
  return (windowInfo, machine, model, config) =>
    renderers.flatMap((r) => r(windowInfo, machine, model, config));
}

/**
 * Machine-specific menu information (`dev/plans/MENU_REDESIGN_PLAN.md`): where each machine's own
 * items appear in the menu. Machine options that are set once (ROM files, the Z88's keyboard layout
 * and LCD) are in Settings › Machine, not here.
 */
export const machineMenuRegistry: Record<string, MachineMenuInfo> = {
  // --- The BASIC Listing view lists ZX81 and ZX80 programs in their own formats too
  [MI_ZX81]: {
    devices: { program: zx8081TapeMenuRenderer },
    viewItems: spectrumIdeRenderer
  },
  [MI_ZX80]: {
    devices: { program: zx8081TapeMenuRenderer },
    viewItems: spectrumIdeRenderer
  },
  [MI_TVC]: {
    devices: { tape: tvcTapeMenuRenderer, disks: tvcDiskMenuRenderer },
    // --- The BASIC Listing view lists TVC BASIC 1.2 and 2.2 programs (`tvcBasicListing.ts`)
    viewItems: spectrumIdeRenderer
  },
  [MI_ENTERPRISE]: {
    // --- The tape (`ep-tape-menus.ts`); the EXDOS card and its drives, the cartridge, Klive's FILE:
    // --- device and its folder, the palette (`ep-menus.ts`)
    devices: { tape: epTapeMenuRenderer, disks: epDiskMenuRenderer },
    hardwareItems: epHardwareRenderer,
    viewItems: spectrumIdeRenderer
  },
  [MI_C64]: {
    // --- The control ports (`c64-menus.ts`), drive 8's disk
    // --- (`cbm-disk-menus.ts`), the Datasette (`cbm-tape-menus.ts`, step 7m), the expansion port (`c64-cart-menus.ts`, step 7n)
    devices: {
      input: combine(c64InputMenuRenderer, mouseMenuRenderer),
      tape: c64TapeMenuRenderer,
      disks: c64DiskMenuRenderer,
      cartridge: c64CartridgeMenuRenderer
    },
    // --- The SID's filter, in Machine › Sound (the PAL delay line is a Settings row: step 7q)
    soundItems: c64SoundRenderer,
    // --- The BASIC Listing view lists BASIC V2 programs (`cbmBasicListing.ts`, step 7h)
    viewItems: spectrumIdeRenderer
  },
  [MI_VIC20]: {
    // --- The control port (`vic20-menus.ts`), the Datasette (`cbm-tape-menus.ts`), drive 8's disk (`cbm-disk-menus.ts`), the
    // --- cartridge (`vic20-cart-menus.ts`); the RAM expansion is in Settings › Machine
    devices: {
      input: combine(vic20InputMenuRenderer, mouseMenuRenderer),
      tape: vic20TapeMenuRenderer,
      disks: vic20DiskMenuRenderer,
      cartridge: vic20CartridgeMenuRenderer
    },
    // --- The BASIC Listing view, as the C64's
    viewItems: spectrumIdeRenderer
  },
  [MI_SAM_COUPE]: {
    // --- The tape, the internal drives and their disks, the mouse and the ROM version (`sam-menus.ts`)
    devices: { tape: samTapeMenuRenderer, disks: samDiskMenuRenderer },
    hardwareItems: samHardwareRenderer,
    viewItems: spectrumIdeRenderer
  },
  [MI_SOUTHERN_CROSS]: {
    // --- The SLOW clock and the front panel's latch view (`sc-menus.ts`)
    hardwareItems: scHardwareRenderer
  },
  [MI_TEC1G]: {
    // --- The serial line and the I/O log (`tec1g-menus.ts`; milestone (f) adds the rest)
    hardwareItems: tec1gHardwareRenderer
  },
  [MI_MBC2]: {
    // --- The clock, the terminal and the serial line (`mbc2-menus.ts`)
    hardwareItems: mbc2HardwareRenderer
  },
  [MI_RC2014]: {
    // --- The ROM chip, the terminal and the serial line (`rc2014-menus.ts`)
    hardwareItems: rc2014HardwareRenderer
  },
  [MI_TEC1]: {
    // --- The clock, the front panel's latch view and the I/O log (`tec1-menus.ts`)
    hardwareItems: tec1HardwareRenderer
  },
  [MI_HT1080Z]: {
    devices: { tape: ht1080zTapeMenuRenderer },
    hardwareItems: ht1080zHardwareRenderer,
    // --- The BASIC Listing view lists Level II BASIC programs (`dev/plans/HT1080Z_PLAN.md` §11)
    viewItems: spectrumIdeRenderer
  },
  [MI_SPECTRUM_48]: {
    // --- The DivMMC (`MC_DIVMMC`) and its SD card (DISK_IMAGES_AND_FILE_SYSTEMS_PLAN C5), or the
    // --- Interface 1 (`MC_INTERFACE1`) and its Microdrives (MICRODRIVE_PLAN): Machine › Interfaces
    devices: { tape: tapeMenuRenderer, interfaces: interfacesMenuRenderer },
    hardwareItems: ulaHardwareRenderer,
    viewItems: spectrumIdeRenderer,
    recordItems: rzxMenuRenderer
  },
  [MI_TIMEX]: {
    devices: {
      tape: tapeMenuRenderer,
      cartridge: timexDockMenuRenderer,
      input: timexJoystickMenuRenderer
    },
    viewItems: spectrumIdeRenderer
  },
  [MI_SPECTRUM_128]: {
    devices: {
      tape: tapeMenuRenderer,
      // --- The Pentagon's Beta 128 (model config `MC_DISK_SUPPORT`; none on the 128K)
      disks: diskMenuRenderer,
      // --- The 128K's DivMMC or Interface 1 (neither on the Pentagon)
      interfaces: interfacesMenuRenderer
    },
    hardwareItems: ulaHardwareRenderer,
    viewItems: spectrumIdeRenderer,
    recordItems: rzxMenuRenderer
  },
  [MI_SCORPION]: {
    devices: { tape: tapeMenuRenderer, disks: diskMenuRenderer },
    viewItems: spectrumIdeRenderer
  },
  [MI_SPECTRUM_3E]: {
    devices: { tape: tapeMenuRenderer, disks: diskMenuRenderer, sdCard: divMmcMenuRenderer },
    viewItems: spectrumIdeRenderer,
    recordItems: rzxMenuRenderer
  },
  [MI_Z88]: {
    hardwareItems: z88ResetRenderer,
    helpLinks: [
      {
        labelKey: "menu.help.z88.userGuide",
        url: "https://kliveide.net/en/library/cambridge-z88/user-guide/"
      },
      {
        labelKey: "menu.help.z88.developersNotes",
        url: "https://kliveide.net/en/library/cambridge-z88/developers-notes/"
      },
      {
        labelKey: "menu.help.z88.bbcBasicGuide",
        url: "https://kliveide.net/en/library/cambridge-z88/bbc-basic/"
      },
      {},
      {
        labelKey: "menu.help.z88.romSource",
        url: "https://bitbucket.org/cambridge/oz/"
      },
      {
        labelKey: "menu.help.z88.thirdPartyApps",
        url: "https://bitbucket.org/cambridge/z88/"
      },
      {
        labelKey: "menu.help.z88.toolsAndGames",
        url: "https://gitlab.com/b4works"
      },
      {
        labelKey: "menu.help.z88.wikipedia",
        url: "https://en.wikipedia.org/wiki/Cambridge_Z88"
      }
    ]
  },
  [MI_ZXNEXT]: {
    devices: {
      tape: tapeMenuRenderer,
      sdCard: sdCardMenuRenderer,
      input: combine(joystickMenuRenderer, mouseMenuRenderer)
    },
    hardwareItems: hotkeyMenuRenderer,
    soundItems: soundOutputMenuRenderer,
    viewItems: combine(spectrumIdeRenderer, nextViewsMenuRenderer),
    debugItems: nextDebugMenuRenderer,
    // --- No `initializer`: a model's SD card working copy is made the first time the model is set up,
    // --- not at every start for every user
    setup: setupZxSpectrumNext
  }
};
