// Available machine IDs
export const MI_SPECTRUM_48 = "sp48";
export const MI_SPECTRUM_128 = "sp128";
export const MI_SPECTRUM_3E = "spp3e";
export const MI_Z88 = "z88";
export const MI_ZXNEXT = "zxnext";
export const MI_ZX80 = "zx80";
export const MI_ZX81 = "zx81";
/** The Timex Computer 2048 (`dev/plans/TIMEX_SCORPION_PLAN.md`; the TC2068/TS2068 join as models) */
export const MI_TIMEX = "timex";
/** The Scorpion ZS-256 (`dev/plans/TIMEX_SCORPION_PLAN.md` G9.4c), on the 128K's core */
export const MI_SCORPION = "scorpion";
/** The HT-1080Z (`dev/plans/HT1080Z_PLAN.md`): Series I, Series II and the /64 as models */
export const MI_HT1080Z = "ht1080z";
/** The Videoton TV Computer (`dev/ai/videoton-tvc.md`): the 64K and the 64K+ as models */
export const MI_TVC = "tvc";
/** The Enterprise 64/128: the 128 and the 64 as models */
export const MI_ENTERPRISE = "ep";
/** The SAM Coupé: the 512K and the 256K as models */
export const MI_SAM_COUPE = "sam";
/** The Commodore 64 (`dev/plans/commodore/C64.md`) */
export const MI_C64 = "c64";
/** The VIC-20 and the VIC-1001 (`dev/plans/commodore/VIC20.md`) */
export const MI_VIC20 = "vic20";
/** The Southern Cross Computer: board 3.3, a front panel and no screen */
export const MI_SOUTHERN_CROSS = "scross";
// --- The TEC-1 Z80 trainer
export const MI_TEC1 = "tec1";
// --- The TEC-1G Z80 computer, the TEC-1's descendant (`dev/plans/TEC1G_PLAN.md`, D3)
export const MI_TEC1G = "tec1g";
// --- The Z80-MBC2, a Z80 with an ATmega32A as its I/O and a serial terminal (`dev/plans/Z80_MBC2_PLAN.md`, D3)
export const MI_MBC2 = "mbc2";
// --- The RC2014, a Z80 kit of plug-in modules and a serial terminal (`dev/plans/RC2014_PLAN.md`)
export const MI_RC2014 = "rc2014";

/**
 * The machines whose emulator screen can show the media strip (the tape and disk files in use),
 * switched by the `emuViewOptions.showMediaInfo` setting.
 */
export const MEDIA_INFO_MACHINE_IDS: string[] = [
  MI_SPECTRUM_48,
  MI_SPECTRUM_128,
  MI_SPECTRUM_3E,
  MI_TIMEX,
  MI_SCORPION,
  MI_HT1080Z,
  MI_TVC,
  MI_SAM_COUPE,
  MI_C64,
  MI_VIC20
];

/** The Commodore machines, whose serial port has drive 8 (`CbmMachineBase.ts`); a model may lack the port */
export const CBM_MACHINE_IDS: string[] = [MI_C64, MI_VIC20];

/**
 * The machines with a raster beam the emulator can show on its paused screen
 * (`dev/plans/BEAM_POSITION_OVERLAY_PLAN.md`): the ZX Spectrum family, the Next, the HT-1080Z, the TVC and the
 * Enterprise. Not
 * the Z88 (an LCD, no beam) or the ZX80/81 (a CPU-generated display). The toolbar button and the View menu
 * item appear only for these.
 */
export const BEAM_POSITION_MACHINE_IDS: string[] = [
  MI_SPECTRUM_48,
  MI_SPECTRUM_128,
  MI_SPECTRUM_3E,
  MI_TIMEX,
  MI_SCORPION,
  MI_ZXNEXT,
  MI_HT1080Z,
  MI_TVC,
  MI_ENTERPRISE,
  MI_SAM_COUPE,
];

/**
 * The machines whose screen can lose its sync, so that a real television showed noise: the ZX81 in
 * FAST mode while a program runs, and the ZX80 whenever it computes. The TV noise setting applies
 * only to these.
 */
export const TV_NOISE_MACHINE_IDS: string[] = [MI_ZX80, MI_ZX81];

/**
 * The machines with a Sinclair ULA whose late timing and snow Klive emulates (the 16K, the 48K and the
 * 128K; `dev/plans/SPECTRUM_ULA_ACCURACY_PLAN.md` Phases 4, 5). The Pentagon among the 128K's models
 * ignores both.
 */
export const ULA_TIMING_MACHINE_IDS: string[] = [MI_SPECTRUM_48, MI_SPECTRUM_128];

// Available machine configuration keys
export const MC_DISK_SUPPORT = "diskSupport";
// --- The TEC-1's configuration: its monitor ROM (`src/common/tec1/monitors.ts`),
// --- its clock in Hz (D5), the 2K RAM in the expansion socket (D6), the user's JMON and utilities ROM files (D2), and
// --- the 2732's MON SELECT switch (false: MON-2; absent or true: MON-1B)
export const MC_TEC1_MONITOR = "tec1Monitor";
export const MC_TEC1_CLOCK = "tec1Clock";
export const MC_TEC1_EXP_RAM = "tec1ExpRam";
export const MC_TEC1_JMON_FILE = "tec1JmonFile";
export const MC_TEC1_UTIL_FILE = "tec1UtilFile";
export const MC_TEC1_MON_SELECT = "tec1MonSelect";
// --- The TEC-1G's configuration (`dev/plans/TEC1G_PLAN.md` §3.4, §5.4): the clock in Hz (SW2, D5); the ROM chip
// --- (`Tec1gRoms.ts`) and the user's chip image; the user's MON3 image (D2); SW3 and SW4, the ROM's A14 and A15 (D9,
// --- from the next RESET); the NMI jumper JP1 ("keypad", "halt", "none"); the CONFIG DIP switches (bits K 1, P 2,
// --- E 4); G.INPUT; what U9 holds ("empty", "ram", "rom") and the user's U9 ROM image; the LCD's character ROM ("A00",
// --- "A02"); the joystick on the numeric keypad; the cartridge line
export const MC_TEC1G_CLOCK = "tec1gClock";
export const MC_TEC1G_ROM = "tec1gRom";
export const MC_TEC1G_ROM_FILE = "tec1gRomFile";
export const MC_TEC1G_MON3_FILE = "tec1gMon3File";
export const MC_TEC1G_ROM_A14 = "tec1gRomA14";
export const MC_TEC1G_ROM_A15 = "tec1gRomA15";
export const MC_TEC1G_NMI = "tec1gNmi";
export const MC_TEC1G_CONFIG = "tec1gConfig";
export const MC_TEC1G_G_INPUT = "tec1gGInput";
export const MC_TEC1G_U9 = "tec1gU9";
export const MC_TEC1G_U9_FILE = "tec1gU9File";
export const MC_TEC1G_LCD_ROM = "tec1gLcdRom";
export const MC_TEC1G_JOYSTICK = "tec1gJoystick";
export const MC_TEC1G_CART = "tec1gCart";
export const MC_TEC1G_SERIAL_BAUD = "tec1gSerialBaud";
export const MC_TEC1G_SERIAL_LOOPBACK = "tec1gSerialLoopback";
export const MC_TEC1G_CARD_RTC = "tec1gCardRtc";
export const MC_TEC1G_CARD_SD = "tec1gCardSd";
// --- The Z80-MBC2 (`dev/plans/Z80_MBC2_PLAN.md`): what IOS keeps in its EEPROM - the clock in Hz (8000000, else 4000000),
// --- the line speed, CP/M's Autoexec - and Klive's own: the flow control ("none", as the board; paced otherwise) and
// --- the firmware's receive buffer (64, else 128)
export const MC_MBC2_CLOCK = "mbc2Clock";
export const MC_MBC2_BAUD = "mbc2Baud";
export const MC_MBC2_AUTOEXEC = "mbc2AutoExec";
export const MC_MBC2_FLOW = "mbc2Flow";
export const MC_MBC2_RX_BUFFER = "mbc2RxBuffer";
// --- What IOS starts (`@common/mbc2/bootModes`; none: its menu) and CP/M's Disk Set, 0-5, also from the EEPROM
export const MC_MBC2_BOOT = "mbc2Boot";
export const MC_MBC2_DISK_SET = "mbc2DiskSet";
// --- The optional modules: the clock (there unless false) and the 16-pin port expander (there when true)
export const MC_MBC2_RTC = "mbc2Rtc";
export const MC_MBC2_GPIO = "mbc2Gpio";
/** A printer adapter on the port expander's pins, which it needs: what it prints goes to a file (`src/main/mbc2-printer.ts`) */
export const MC_MBC2_PRINTER = "mbc2Printer";
/** Where Run starts a program: "cpm", under CP/M 2.2 from the user's card; on the bare board otherwise */
export const MC_MBC2_RUN = "mbc2Run";
/** The Z80-MBC2's SD card takes no writes: a program gets a disk error */
export const MC_MBC2_SD_PROTECT = "mbc2SdProtect";
// --- The terminal: "uterm" (80 x 30, answers no questions) or a VT100 (80 x 24), its colour, and what Backspace sends
export const MC_MBC2_TERMINAL = "mbc2Terminal";
export const MC_MBC2_TERMINAL_COLOR = "mbc2TerminalColor";
export const MC_MBC2_BACKSPACE = "mbc2Backspace";
// --- The RC2014 (`dev/plans/RC2014_PLAN.md`): the ROM chip ("scm", the Small Computer Monitor, the default, or
// --- "file") and its file, the jumpers (the first 8K bank of the chip the window shows, and the window's size in K: 8, 16 or
// --- 32), the CPU's clock in Hz (the Pro's clock module), the Digital I/O module (false: taken out),
// --- the flow control ("none", as the board; paced otherwise), and the terminal: "30" for 80 x 30 (80 x 24 otherwise), its
// --- colour, and what Backspace sends
export const MC_RC2014_ROM = "rc2014Rom";
export const MC_RC2014_ROM_FILE = "rc2014RomFile";
export const MC_RC2014_ROM_BANK = "rc2014RomBank";
export const MC_RC2014_ROM_PAGE = "rc2014RomPage";
export const MC_RC2014_CLOCK = "rc2014Clock";
export const MC_RC2014_CF_PROTECT = "rc2014CfProtect";
export const MC_RC2014_DIGITAL_IO = "rc2014DigitalIo";
export const MC_RC2014_FLOW = "rc2014Flow";
/** Where Run starts a program on a kit with a card: "cpm", under CP/M 2.2 from the user's card; through the monitor otherwise */
export const MC_RC2014_RUN = "rc2014Run";
/** The clock module at C0h, and its battery-backed RAM as hex digits; the sound module: "rev5", "msx" or "coleco" */
export const MC_RC2014_RTC = "rc2014Rtc";
export const MC_RC2014_RTC_RAM = "rc2014RtcRam";
export const MC_RC2014_SOUND = "rc2014Sound";
export const MC_RC2014_TERMINAL = "rc2014Terminal";
export const MC_RC2014_TERMINAL_COLOR = "rc2014TerminalColor";
export const MC_RC2014_BACKSPACE = "rc2014Backspace";
export const MC_SCREEN_FREQ = "screenFreq";
export const MC_MEM_SIZE = "memSize";
export const MC_SCREEN_SIZE = "screenSize";
export const MC_Z88_INTROM = "intROM";
export const MC_Z88_USE_DEFAULT_ROM = "useDefaultRom";
export const MC_Z88_INTROM_SIZE = "intROMSize";
export const MC_Z88_INTRAM = "intRAM";
export const MC_Z88_SLOT0 = "slot0";
export const MC_Z88_SLOT1 = "slot1";
export const MC_Z88_SLOT2 = "slot2";
export const MC_Z88_SLOT3 = "slot3";
export const MC_Z88_KEYBOARD = "keyboard";
export const MC_SP48_ROM_FILE = "sp48RomFile";
/** ZX80 only: the 8K ZX81 ROM upgrade instead of the 4K ZX80 ROM */
export const MC_ZX80_ROM8K = "zx80Rom8K";
/**
 * +2A/+3/+2E/+3E only: the ROM set the machine boots (`p3RomSets.ts`): "plus3e" (the default when
 * absent, so projects and state files from before the Amstrad ROMs keep the +3E ROMs),
 * "amstrad40", "amstrad41" or "amstrad41es"
 */
export const MC_SP3_ROM_SET = "sp3RomSet";
/**
 * ZX Spectrum 128K only: the timing the core runs (`sp128Timings.ts`): "sp128" (the default when
 * absent, so projects and state files from before the Pentagon keep the 128K) or "pentagon"
 */
export const MC_SP128_TIMING = "sp128Timing";
/** Timex only: the model the core runs (`timexModels.ts`): "tc2048" */
export const MC_TIMEX_MODEL = "timexModel";
/** Scorpion only: the 128K core runs as the Scorpion ZS-256 */
export const MC_SCORPION = "scorpion";
/** HT-1080Z only: the model the core runs (`ht1080zMachineInfo.ts`): "s1", "s2" or "s64" */
export const MC_HT_MODEL = "htModel";
/** Videoton TVC only: the model the core runs (`tvcMachineInfo.ts`): "64" or "64p" */
export const MC_TVC_MODEL = "tvcModel";
/** The Videoton TVC's HBF floppy interface card in slot 0, with VT-DOS (true: plugged in) */
export const MC_TVC_HBF = "tvcHbf";
/** Enterprise only: the model the core runs (`epMachineInfo.ts`): "128" or "64" */
export const MC_EP_MODEL = "epModel";
/** Enterprise only: IS-BASIC in the cartridge slot (absent or true: plugged in; false boots the word processor) */
export const MC_EP_CARTRIDGE = "epCartridge";
/** Enterprise only: NICK's colour levels: "resistor" (absent: the board's DAC) or "linear" (the guide's formula) */
export const MC_EP_PALETTE = "epPalette";
/** Enterprise only: Klive's FILE: device ROM at segment 10h (absent or true: fitted) */
export const MC_EP_HOSTFS = "epHostFs";
/** Enterprise only: the EXDOS floppy interface card, with its EXDOS 1.3 ROM at segments 20h-21h (true: fitted) */
export const MC_EP_EXDOS = "epExdos";
/** C64 only: the PAL delay line's chroma blend in the palette stage (absent: off; true: on) */
export const MC_C64_PAL_BLEND = "c64PalBlend";
/**
 * C64 only: the host joystick sides on the control ports (absent: the left side drives port 2, where most
 * games read the joystick, and the right side port 1; true: swapped). Applied live, without a restart.
 */
export const MC_C64_SWAP_PORTS = "c64SwapPorts";
/**
 * C64 only: what is plugged into control port 1 / 2 (`C64PortDevice`: absent or "joystick", "paddles", "mouse"
 * for a 1351 in proportional mode, or "none"). Paddles and the 1351 take the captured host mouse. Applied live.
 */
export const MC_C64_PORT1_DEVICE = "c64Port1Device";
export const MC_C64_PORT2_DEVICE = "c64Port2Device";
/**
 * C64 only: the 6581's filter (`dev/plans/commodore/SID_STAGE_B.md`): absent or "accurate" for the non-linear model
 * (stage B), "linear" for stage A's linear filter. The 8580's filter is linear either way. Applied live.
 */
export const MC_C64_SID_FILTER = "c64SidFilter";
/**
 * C64 only: the 6581 filter curve's bias in thousandths, -1000..1000 (absent: 0): positive moves the curve's
 * midpoint up, so the same cutoff setting sounds darker, as real 6581s differ from chip to chip. Applied live.
 */
export const MC_C64_SID_FILTER_BIAS = "c64SidFilterBias";
/** C64 only: drive 8's motor and head sounds (`drive-sound.c`): true to hear them (absent: off). Applied live */
export const MC_C64_DRIVE_SOUND = "c64DriveSound";
/**
 * VIC-20 only: the RAM expansion's blocks, OR-ed together (`vic20MachineInfo.ts`, VIC20_RAM_*; absent: none). Changing
 * it restarts the machine.
 */
export const MC_VIC20_RAM = "vic20Ram";
/**
 * VIC-20 only: what is plugged into the control port (`vic20PortDevices.ts`): absent or "joystick", "paddles", "lightpen"
 * or "none". Applied live.
 */
export const MC_VIC20_PORT_DEVICE = "vic20PortDevice";
/** VIC-20 only: drive 8's motor and head sounds: true to hear them (absent: off) */
export const MC_VIC20_DRIVE_SOUND = "vic20DriveSound";
/** SAM Coupé only: the model the core runs (`samMachineInfo.ts`): "512" or "256" */
export const MC_SAM_MODEL = "samModel";
/** SAM Coupé only: the internal disk drives fitted, 0, 1 (absent: the default) or 2 */
export const MC_SAM_DRIVES = "samDrives";
/** SAM Coupé only: external memory, in MB: 0 (absent) or 1 (one 1 MB pack on ports 80h/81h) */
export const MC_SAM_EXTMEM = "samExtMem";
/** SAM Coupé only: the MGT mouse interface on FFFEh (absent or true: fitted) */
export const MC_SAM_MOUSE = "samMouse";
/** SAM Coupé only: the ROM: "30" (absent: ROM 3.0) or "31" (`SamRoms.ts`) */
export const MC_SAM_ROM = "samRom";
/**
 * The 48K, the 128K (its own timing, not the Pentagon's or the Scorpion's) and the +2A/+3/+2E/+3E: a
 * DivMMC is connected (`dev/plans/DISK_IMAGES_AND_FILE_SYSTEMS_PLAN.md` C5). It boots the esxDOS ROM the
 * user names (`SETTING_EMU_ESXDOS_ROM`) from the SD card the SD card menu names.
 */
export const MC_DIVMMC = "divMmc";
/**
 * The 48K and the 128K (its own timing): a ZX Interface 1 is connected, with its Microdrives
 * (`dev/plans/MICRODRIVE_PLAN.md`). Never together with the DivMMC: both decode port $E7 (Q4).
 */
export const MC_INTERFACE1 = "interface1";

// Available machine config keys
export const MF_TAPE_SUPPORT = "tapeSupport";
export const MF_MOUSE_SUPPORT = "mouseSupport";
export const MF_JOYSTICK_SUPPORT = "joystickSupport";
export const MF_ROM = "rom";
export const MF_BANK = "bank";
export const MF_ULA = "ula";
export const MF_PSG = "psg";
export const MF_BLINK = "blink";
export const MF_Z80 = "z80Cpu";
/** The machine's first CPU is a 6502 (derived from `MachineInfo.cpus`, as `MF_Z80` is) */
export const MF_M6502 = "m6502Cpu";
export const MF_ALLOW_CLOCK_MULTIPLIER = "allowClockMultiplier";
export const MF_ALLOW_SCAN_LINES = "allowScanLines";
/**
 * Whether code can be injected straight into the machine's memory.
 *
 * Not every target can take code that way. A ZX Spectrum Next build is delivered as a `.nex` file
 * the machine loads for itself, so "inject into the paused machine" has no meaning there — which is
 * why the Next needed a special case in `injectCode` before this feature existed.
 *
 * Read with `?? true`, so a machine that does not mention it keeps the behaviour it has today; every
 * machine in the registry states it explicitly all the same, because the interesting answer is the
 * `false` and a reader should not have to infer the rest.
 *
 * This gates the *inject* operation only. Run and debug remain available on machines without it:
 * they deliver the code by whatever route the machine does support.
 */
export const MF_INJECT_SUPPORT = "injectSupport";
/**
 * Whether the machine records execution history in debug sessions
 * (`dev/plans/EXECUTION_HISTORY_VIEWER_PLAN.md` D12): the Execution History document, its commands and
 * its menu item gate on this, not on a list of machine ids, so a core that starts recording lights
 * them up by setting it here.
 */
export const MF_EXEC_HISTORY = "execHistory";

/**
 * Whether the machine keeps a reverse-debugging timeline in debug sessions
 * (`dev/plans/REVERSE_DEBUGGING_PLAN.md` D19): set per core once it passes the journal-replay
 * determinism test (`test/wasm/reverse/journal-replay-determinism.test.ts`).
 */
export const MF_REVERSE_DEBUG = "reverseDebug";

/**
 * Whether the machine's core keeps an access profile: code coverage, the memory heat map and the
 * profiler's time (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md` D15). Debug -> Code Coverage, the
 * `coverage` commands, the editor strip, the disassembly cell and the memory view's Heat selector
 * gate on this; set per core once its mapping test passes (Phase 2).
 */
export const MF_PROFILE = "profile";

/**
 * Whether the machine has sound and its core reports its sources one by one for the audio mixer: View > Machine Views
 * > Audio Mixer, the `show-audio-mixer` command
 * and the emulator's sound popover gate on this. The ZX80 and the ZX81 have no sound.
 */
export const MF_AUDIO_MIXER = "audioMixer";

// Available custom tool keys
export const CT_DISASSEMBLER = "disassembler";
export const CT_CUSTOM_DISASSEMBLER = "customDisassembler";
export const CT_DISASSEMBLER_VIEW = "disassemblyView";
