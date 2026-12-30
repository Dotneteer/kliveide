/*
 * File › Open File… and files dropped onto the emulator window (`dev/plans/MENU_REDESIGN_PLAN.md` §3):
 * one way to open every file the emulator understands. `droppedFileAction` decides what a file is;
 * this module carries the decision out with the same code the old per-type menu items used.
 */
import fs from "fs";
import path from "path";
import { app, BrowserWindow, dialog } from "electron";

import { EMULATOR_FILE_EXTENSIONS, droppedFileAction } from "@common/utils/dropped-file-action";
import { machineRegistry } from "@common/machines/machine-registry";
import {
  MC_SAM_DRIVES,
  MC_VIC20_RAM,
  MF_TAPE_SUPPORT,
  MI_C64,
  MI_HT1080Z,
  MI_SAM_COUPE,
  MI_SOUTHERN_CROSS,
  MI_TEC1,
  MI_TEC1G, MI_MBC2, MI_RC2014,
  MI_TVC,
  MI_VIC20
} from "@common/machines/constants";
import { isIntelHexProblem, readIntelHex, type IntelHexProblem } from "@common/utils/intelHex";
import { describeScPlacementProblem, isScPlacementProblem, placeScCode } from "@common/southernCross/codePlacement";
import {
  describeTec1PlacementProblem,
  isTec1PlacementProblem,
  placeTec1Code,
  tec1PlacementOptionsOf
} from "@common/tec1/codePlacement";
import {
  describeTec1gPlacementProblem,
  isTec1gPlacementProblem,
  placeTec1gCode,
  tec1gPlacementOptionsOf
} from "@common/tec1g/codePlacement";
import { rc2014ProfileOf, rc2014RomSizeOf, rc2014RunsUnderCpm } from "@emu/machines/rc2014/rc2014Profiles";
import { describeRc2014PlacementProblem, isRc2014PlacementProblem, placeRc2014Code, rc2014ComImage, rc2014RunRefusal } from "@common/rc2014/codePlacement";
import { offerRc2014Monitor } from "./machine-menus/rc2014-menus";
import { CPM_PROGRAM_START } from "@common/cpm/comProgram";
import { describeMbc2PlacementProblem, isMbc2PlacementProblem, placeMbc2Code } from "@common/mbc2/codePlacement";
import { c64ModelRefusal, type C64Part } from "@emu/machines/commodore/c64/c64Profiles";
import type { CodeToInject } from "@common/abstractions/CodeToInject";
import { readCbmProgram } from "@common/commodore/programFiles";
import { isTapProblem, readTap } from "@emu/machines/commodore/TapFile";
import { describeTapProblem, tapPlatformOf } from "@common/commodore/tapProblems";
import { getEmuApi } from "@messaging/MainToEmuMessenger";
import { logEmuEvent } from "./registeredMachines";
import { insertCbmDiskFromFile } from "./machine-menus/cbm-disk-menus";
import { setC64CartridgeFile } from "./machine-menus/c64-cart-menus";
import { setVic20CartridgeFile } from "./machine-menus/vic20-cart-menus";
import { setVic20Ram } from "./machine-menus/vic20-menus";
import { describeVic20PlacementProblem, isVic20PlacementProblem, vic20FitForProgram } from "@common/commodore/vic20CodePlacement";
import { VIC20_RAM_PRESETS, vic20RamBlocks } from "@emu/machines/commodore/vic20/vic20MachineInfo";
import { MachineControllerState } from "@abstractions/MachineControllerState";
import { getIdeApi } from "@messaging/MainToIdeMessenger";
import { mainStore } from "./main-store";
import { saveKliveProject } from "./projects";
import { appSettings, saveAppSettings } from "./settings-utils";
import { setSelectedDiskFile, setSelectedTapeFile } from "./machine-menus/zx-specrum-menus";
import { loadMachineStateFile } from "./machine-menus/state-menus";
import { openDebugRecordingFile } from "./debug-recording-menus";
import { t } from "@common/i18n/i18n";
import { sniffFileContentKind } from "./sniff-content-kind";

/** The settings key of the folder File › Open File… last opened a file from */
const OPEN_FILE_FOLDER = "openFileFolder";

/**
 * Asks for a file and opens it in the emulator (File › Open File…).
 * @param window The window that owns the dialog
 */
export async function pickAndOpenEmulatorFile(window: BrowserWindow): Promise<void> {
  const result = await dialog.showOpenDialog(window, {
    title: t("messages.file.openFile"),
    defaultPath: appSettings?.folders?.[OPEN_FILE_FOLDER] || app.getPath("home"),
    filters: [
      { name: t("common.filter.emulatorFiles"), extensions: EMULATOR_FILE_EXTENSIONS },
      { name: t("common.filter.spectrumSnapshots"), extensions: ["sna", "z80", "szx"] },
      { name: t("common.filter.z88Snapshots"), extensions: ["z88"] },
      { name: t("common.filter.machineStates"), extensions: ["kls"] },
      { name: t("common.filter.debugRecordings"), extensions: ["klr"] },
      { name: t("common.filter.rzxRecordingsShort"), extensions: ["rzx"] },
      { name: t("common.filter.tapes"), extensions: ["tap", "tzx"] },
      { name: t("common.filter.ht1080zTapes"), extensions: ["cas", "cmd", "bas"] },
      { name: t("common.filter.tvcTapes"), extensions: ["cas"] },
      { name: t("common.filter.epTapes"), extensions: ["tap", "wav"] },
      { name: t("common.filter.samDisks"), extensions: ["mgt", "dsk", "sad", "sbt"] },
      { name: t("common.filter.c64Files"), extensions: ["prg", "p00", "t64", "d64", "g64", "crt"] },
      { name: t("common.filter.intelHex"), extensions: ["hex", "ihx"] },
      { name: t("common.filter.allFiles"), extensions: ["*"] }
    ],
    properties: ["openFile"]
  });
  if (result.canceled || result.filePaths.length < 1) return;
  const filename = result.filePaths[0];
  appSettings.folders ??= {};
  appSettings.folders[OPEN_FILE_FOLDER] = path.dirname(filename);
  saveAppSettings();
  await openEmulatorFile(window, filename, t("messages.file.openFile"));
}

/**
 * Opens a file in the emulator, routed by its extension. Problems are shown in a message box.
 * @param window The window that owns the message boxes
 * @param filename The file's full path
 * @param title The message boxes' title
 * @returns An error message, or undefined when the file was opened
 */
export async function openEmulatorFile(
  window: BrowserWindow | undefined,
  filename: string,
  title: string
): Promise<string | undefined> {
  const action = droppedFileAction(filename);
  let error: string | undefined;
  if (action.kind === "command") {
    const result = await getIdeApi().executeCommand(action.command);
    error = result?.success ? undefined : (result?.finalMessage ?? t("messages.couldNotOpen", { file: filename }));
  } else if (action.kind === "state") {
    // --- The state flow asks before a forced load and reports its own problems
    const owner = window ?? BrowserWindow.getFocusedWindow();
    if (owner) {
      await loadMachineStateFile(owner, filename);
      return undefined;
    }
    const result = await getIdeApi().executeCommand(action.command);
    error = result?.success ? undefined : (result?.finalMessage ?? t("messages.couldNotOpen", { file: filename }));
  } else if (action.kind === "recording") {
    // --- The recording flow offers the end state of another build's recording (D16)
    const owner = window ?? BrowserWindow.getFocusedWindow();
    if (owner) {
      await openDebugRecordingFile(owner, filename);
      return undefined;
    }
    const result = await getIdeApi().executeCommand(action.command);
    error = result?.success ? undefined : (result?.finalMessage ?? t("messages.couldNotOpen", { file: filename }));
  } else if (action.kind === "basic") {
    // --- A .bas by its content (HT1080Z_TAPE_VIEWERS_PLAN D6): a tokenised HT program is a tape, text
    // --- is BASIC source, opened in the IDE when it belongs to the open project
    if (sniffFileContentKind(filename) === "ht1080zBasic") {
      error = await insertHtTape(filename);
    } else {
      const folder = mainStore.getState()?.project?.folderPath;
      if (folder && path.resolve(filename).startsWith(path.resolve(folder) + path.sep)) {
        const result = await getIdeApi().executeCommand(`nav "${filename.replace(/\\/g, "/")}"`);
        error = result?.success ? undefined : (result?.finalMessage ?? t("messages.couldNotOpen", { file: filename }));
      } else {
        error = t("emu.media.tape.ht1080z.basNotTokenised", { file: filename });
      }
    }
  } else if (action.kind === "intelHex") {
    error = await loadIntelHexProgram(filename);
  } else if (action.kind === "samDisk") {
    error = await insertSamDisk(filename, action.ext);
  } else if (action.kind === "cbmProgram") {
    error = await loadCbmProgram(filename, action.ext);
  } else if (action.kind === "cbmDisk") {
    error = await loadCbmDisk(window, filename);
  } else if (action.kind === "cbmCartridge") {
    error = await loadCbmCartridge(filename);
  } else if (action.kind === "htTape") {
    error = await insertHtTape(filename);
  } else if (action.kind === "tape" && tapPlatformOf(mainStore.getState()?.emulatorState?.machineId) !== undefined) {
    error = await loadCbmTape(filename);
  } else if (action.kind === "tape") {
    const machineId = mainStore.getState()?.emulatorState?.machineId;
    const machine = machineRegistry.find((m) => m.machineId === machineId);
    if (!machine?.features?.[MF_TAPE_SUPPORT]) {
      error = machine?.displayName
        ? t("messages.file.noTapeDeck", { machine: machine.displayName })
        : t("messages.file.noTapeDeckCurrent");
    } else {
      error = await setSelectedTapeFile(filename, false);
      if (!error) await saveKliveProject();
    }
  } else {
    error = action.message;
  }
  if (error) {
    const owner = window ?? BrowserWindow.getFocusedWindow();
    const options = { type: "error" as const, title, message: error };
    await (owner ? dialog.showMessageBox(owner, options) : dialog.showMessageBox(options));
  }
  return error;
}

/** The text of an Intel HEX file's problem */
function describeIntelHexProblem(problem: IntelHexProblem, file: string): string {
  const line = problem.line ?? 0;
  switch (problem.problem) {
    case "empty":
      return t("messages.intelHex.empty", { file });
    case "checksum":
      return t("messages.intelHex.checksum", { file, line });
    case "recordType":
      return t("messages.intelHex.recordType", { file, line });
    case "beyond64K":
      return t("messages.intelHex.beyond64K", { file, line });
    case "overlap":
      return t("messages.intelHex.overlap", { file, line });
    default:
      return t("messages.intelHex.syntax", { file, line });
  }
}

/**
 * An Intel HEX program (`dev/plans/TEC1G_PLAN.md` §3.8): on the Southern Cross, the TEC-1, the TEC-1G, the Z80-MBC2
 * or the RC2014, placed by Run's rules and started as Run starts code: by the monitor, by IOS's boot, or as the ROM.
 * The file's start record, when it has one, is the entry; otherwise its lowest address. Refused on other machines.
 */
async function loadIntelHexProgram(filename: string): Promise<string | undefined> {
  const emulatorState = mainStore.getState()?.emulatorState;
  const machineId = emulatorState?.machineId;
  if (machineId !== MI_SOUTHERN_CROSS && machineId !== MI_TEC1 && machineId !== MI_TEC1G && machineId !== MI_MBC2 && machineId !== MI_RC2014) {
    const name = machineRegistry.find((m) => m.machineId === machineId)?.displayName;
    return name ? t("messages.intelHex.otherMachine", { machine: name }) : t("messages.intelHex.noMachine");
  }
  let text: string;
  try {
    text = fs.readFileSync(filename, "latin1");
  } catch (err) {
    return t("messages.readFileError", { file: filename, error: (err as Error).message });
  }
  const image = readIntelHex(text);
  if (isIntelHexProblem(image)) return describeIntelHexProblem(image, path.basename(filename));
  const segments = image.segments.map((s) => ({ startAddress: s.address, emittedCode: s.data }));
  let placement: { segments: { startAddress: number; emittedCode: ArrayLike<number> }[]; entry: number };
  if (machineId === MI_RC2014 && rc2014RunsUnderCpm(rc2014ProfileOf(emulatorState?.modelId), emulatorState?.config)) {
    const com = rc2014ComImage(segments, image.start);
    if ("code" in com) return describeRc2014PlacementProblem(com);
    placement = { segments, entry: CPM_PROGRAM_START };
  } else if (machineId === MI_RC2014) {
    const rc2014 = placeRc2014Code(segments, image.start, rc2014RomSizeOf(emulatorState?.modelId));
    if (isRc2014PlacementProblem(rc2014)) return describeRc2014PlacementProblem(rc2014);
    if (rc2014.target === "ram" && !(await offerRc2014Monitor())) return rc2014RunRefusal(rc2014ProfileOf(emulatorState?.modelId));
    placement = rc2014;
  } else if (machineId === MI_MBC2) {
    const mbc2 = placeMbc2Code(segments, image.start);
    if (isMbc2PlacementProblem(mbc2)) return describeMbc2PlacementProblem(mbc2);
    placement = mbc2;
  } else if (machineId === MI_TEC1G) {
    const options = tec1gPlacementOptionsOf(emulatorState?.config);
    const tec1g = placeTec1gCode(options, segments, image.start);
    if (isTec1gPlacementProblem(tec1g)) return describeTec1gPlacementProblem(options, tec1g);
    placement = tec1g;
  } else if (machineId === MI_TEC1) {
    const options = tec1PlacementOptionsOf(emulatorState?.modelId, emulatorState?.config);
    const tec1 = placeTec1Code(options, segments, image.start);
    if (isTec1PlacementProblem(tec1)) return describeTec1PlacementProblem(options, tec1);
    placement = tec1;
  } else {
    const sc = placeScCode(segments, image.start);
    if (isScPlacementProblem(sc)) return describeScPlacementProblem(sc);
    placement = sc;
  }
  const code: CodeToInject = {
    model: machineId,
    segments: placement.segments.map((s) => ({
      startAddress: s.startAddress,
      bankOffset: 0,
      emittedCode: Array.from(s.emittedCode)
    })),
    entryAddress: placement.entry,
    options: {}
  };
  try {
    await getEmuApi().runCodeCommand(code, undefined, false, false);
  } catch (err) {
    return (err as Error).message ?? String(err);
  }
  const address = `$${placement.entry.toString(16).toUpperCase().padStart(4, "0")}`;
  await logEmuEvent(`${path.basename(filename)} loaded and started at ${address}`);
  return undefined;
}

/**
 * Puts a SAM Coupé disk into drive A: only while the SAM runs. A `.dsk`
 * is the SAM's because the SAM runs; on another machine it stays a file this command does not open.
 * @returns An error message, or undefined when the disk went in
 */
async function insertSamDisk(filename: string, ext: string): Promise<string | undefined> {
  const emulatorState = mainStore.getState()?.emulatorState;
  const machineId = emulatorState?.machineId;
  if (machineId !== MI_SAM_COUPE) {
    if (ext === "dsk") return t("messages.file.unsupportedExt", { ext });
    const name = machineRegistry.find((m) => m.machineId === machineId)?.displayName;
    return name ? t("messages.file.samDiskOtherMachine", { machine: name }) : t("messages.file.samDiskNoMachine");
  }
  const drives = Number(emulatorState?.config?.[MC_SAM_DRIVES] ?? 1);
  if (drives < 1) return t("messages.file.samNoDrives");
  await setSelectedDiskFile(0, filename, false);
  await saveKliveProject();
  return undefined;
}

/**
 * Puts an HT-1080Z tape into the HT-1080Z's deck (`dev/plans/HT1080Z_PLAN.md` §9), or a `.cas` into the
 * Videoton TVC's (`dev/ai/videoton-tvc.md`, "Tape, disks and files"): refused on any other machine,
 * with the reason
 * @returns An error message, or undefined when the tape went in
 */
async function insertHtTape(filename: string): Promise<string | undefined> {
  const machineId = mainStore.getState()?.emulatorState?.machineId;
  const tvcTape = machineId === MI_TVC && filename.toLowerCase().endsWith(".cas");
  if (machineId !== MI_HT1080Z && !tvcTape) {
    const name = machineRegistry.find((m) => m.machineId === machineId)?.displayName;
    return name ? t("commands.tapeLoad.refusedHtTape", { machine: name }) : t("commands.tapeLoad.refusedHtTapeNoMachine");
  }
  const error = await setSelectedTapeFile(filename, false);
  if (!error) await saveKliveProject();
  return error;
}

/**
 * Why a Commodore file cannot be opened on the machine running now, or undefined on the VIC-20 and on a C64 model that has the
 * part the file needs (8c: the SX-64 has no cassette port, the C64GS no cassette or serial port and no BASIC)
 */
function cbmRefusal(part?: C64Part): string | undefined {
  const emu = mainStore.getState()?.emulatorState;
  const machineId = emu?.machineId;
  if (machineId === MI_VIC20) return undefined;
  if (machineId === MI_C64) return part ? c64ModelRefusal(emu?.modelId, part) : undefined;
  const name = machineRegistry.find((m) => m.machineId === machineId)?.displayName;
  return name ? t("messages.file.c64FileOtherMachine", { machine: name }) : t("messages.file.c64FileNoMachine");
}

/**
 * Loads a `.prg`, `.p00` or `.t64` into the C64's or the VIC-20's RAM and starts it as Run does: power on to READY, the
 * bytes at the file's load address, BASIC's pointers, then `RUN` (a BASIC program where BASIC starts) or `SYS <address>`
 * (`dev/plans/commodore/IDE_INTEGRATION.md` step 7l). The VIC-20 first gets the RAM the program needs, or the program goes in
 * as a cartridge (`dev/plans/commodore/VIC20.md`, D-9.5)
 * @returns An error message, or undefined when the program was started
 */
async function loadCbmProgram(filename: string, ext: string): Promise<string | undefined> {
  const refusal = cbmRefusal("basic");
  if (refusal) return refusal;
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(fs.readFileSync(filename));
  } catch (err) {
    return t("messages.cbmProgram.readFailed", { file: filename, error: (err as Error).message });
  }
  const emu = mainStore.getState()?.emulatorState;
  const machine = emu?.machineId === MI_VIC20 ? MI_VIC20 : MI_C64;
  const program = readCbmProgram(bytes, ext, machine);
  if (typeof program === "string") return program;
  const address = `$${program.address.toString(16).toUpperCase().padStart(4, "0")}`;
  if (machine === MI_VIC20) {
    const ram = vic20RamBlocks(emu?.config?.[MC_VIC20_RAM]);
    const fit = vic20FitForProgram({ startAddress: program.address, emittedCode: program.data }, ram);
    if (isVic20PlacementProblem(fit)) return describeVic20PlacementProblem(fit);
    if ("cartridge" in fit) {
      // --- The port takes a .prg by its load address, not a .p00 or a .t64
      return ext === "prg" ? await loadCbmCartridge(filename) : t("messages.vic20.cartridgeInArchive", { address });
    }
    if (fit.ram !== ram) {
      await setVic20Ram(fit.ram);
      const name = VIC20_RAM_PRESETS.find((p) => p.blocks === fit.ram)?.id ?? "";
      await logEmuEvent(`${path.basename(filename)} loads at ${address}: the RAM expansion is now ${name === "none" ? name : name.toUpperCase()}`);
    }
  }
  const code: CodeToInject = {
    model: machine,
    segments: [{ startAddress: program.address, bankOffset: 0, emittedCode: Array.from(program.data) }],
    options: {}
  };
  try {
    await getEmuApi().runCodeCommand(code, undefined, false, false);
  } catch (err) {
    return (err as Error).message ?? String(err);
  }
  await logEmuEvent(`${path.basename(filename)} loaded at ${address} and started`);
  return undefined;
}

/**
 * A `.tap` on the C64 or the VIC-20 (IDE_INTEGRATION.md step 7m): into the Datasette with PLAY held, then Load and Run (the
 * machine starts and types `LOAD`, then `RUN`). A file the Datasette does not play is refused with the reason.
 */
async function loadCbmTape(filename: string): Promise<string | undefined> {
  const emu = mainStore.getState()?.emulatorState;
  const platform = tapPlatformOf(emu?.machineId);
  const refusal = emu?.machineId === MI_C64 ? c64ModelRefusal(emu.modelId, "datasette") : undefined;
  if (refusal) return refusal;
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(fs.readFileSync(filename));
  } catch (err) {
    return t("messages.readFileError", { file: filename, error: (err as Error).message });
  }
  const tap = readTap(bytes, platform);
  if (isTapProblem(tap)) return describeTapProblem(tap, filename, platform);
  const error = await setSelectedTapeFile(filename, false);
  if (error) return error;
  await saveKliveProject();
  await getEmuApi().startTapeLoad(false);
  await logEmuEvent(`${path.basename(filename)} in the Datasette: LOAD and RUN`);
  return undefined;
}

/**
 * Puts a `.d64` or `.g64` into drive 8 and loads and runs its first program: the machine restarts, then its LOAD of the first
 * file and `RUN` are typed at READY (`dev/plans/commodore/IDE_INTEGRATION.md` step 7l)
 * @returns An error message, or undefined when the disk went in
 */
async function loadCbmDisk(window: BrowserWindow | undefined, filename: string): Promise<string | undefined> {
  const refusal = cbmRefusal("iec");
  if (refusal) return refusal;
  const error = await insertCbmDiskFromFile(window, filename);
  if (error) return error;
  await getEmuApi().issueMachineCommand("restart");
  await getEmuApi().issueMachineCommand("custom", "loadAndRunDisk");
  await logEmuEvent("Load and Run typed for the disk in drive 8");
  return undefined;
}

/**
 * A `.crt` on the C64 (IDE_INTEGRATION.md step 7n, D-7.17) or the VIC-20 (a `.prg` for $A000 too): into the expansion port, and
 * the machine powered on with it (a running machine power-cycles as the cartridge goes in; a stopped one starts)
 * @returns An error message, or undefined when the cartridge went in
 */
async function loadCbmCartridge(filename: string): Promise<string | undefined> {
  const refusal = cbmRefusal();
  if (refusal) return refusal;
  const vic20 = mainStore.getState()?.emulatorState?.machineId === MI_VIC20;
  const error = await (vic20 ? setVic20CartridgeFile : setC64CartridgeFile)(filename, false);
  if (error) return error;
  await saveKliveProject();
  const state = mainStore.getState()?.emulatorState?.machineState;
  if (state !== MachineControllerState.Running && state !== MachineControllerState.Paused) {
    await getEmuApi().issueMachineCommand("start");
  }
  return undefined;
}
