/*
 * ZX Spectrum Next test harness - the public surface. Import from here in tests:
 *
 *   import { createSession } from "../harness/zxnext";
 *
 * See README.md in this folder.
 */

// --- Scripting: drive one real machine (the WASM core) from a vitest test
export {
  NextTestSession,
  createSession,
  hex,
  READY_REG,
  READY_VALUE,
  type AudioSample,
  type CopperHit,
  type Hotkey,
  type IdeState,
  type Program,
  type NextRegHit,
  type Registers,
  type RtcTime,
  type SessionOptions,
  type WritableRegisters
} from "./script/session";
export { forEachProfile } from "./script/profiles";
export { MemorySdCard, SD_SECTOR_BYTES, type SdCardBacking } from "./script/sd-card";
export { bootNextZxos, nextZxosMenuShown, type NextZxosBoot } from "./script/nextzxos";
export { copySdCard, nextSdBaseImage } from "./core/sdCards";
export { type UartFrame, type UartIndex } from "./script/uart-peer";
export { piI2sWord, type PiI2sSamples } from "./script/pi-i2s";
export { type MouseButton, type MouseEvent } from "./script/mouse";
export { JOY_BUTTONS, type JoyButton, type JoySide } from "./script/joystick";
export { MATRIX_KEYS, NEXT_EXTRA_KEYS, type ExtraKey, type MatrixKey, type NextKey } from "./script/keys";

// --- Machines and low-level helpers
export { createCore, readNextRegDirect, runDisplayedFrame, type NextMachine, type NextRtcOptions } from "./core/machines";
export { readNextRom, readPublicFile, readNextRomImages } from "./core/roms";
export { captureFrame, pixelHex, rowRuns, summarizeRows, type Frame, type RowRun } from "./core/frame";
export { frameHash, framePng } from "./core/capture";
export { compileNexFile, type CompiledNex } from "./core/compile-nex";
export { loadNexDirect, readNextReg, writeNextReg } from "@common/headless/nexLoad";
export { copperLineToBufferRow, displayFileAddress, paperXToBufferX, waitHToBufferX } from "./core/beam";
export { next8ToHex, parseColor, rgb333ToHex, ULA_COLORS } from "./core/colors";
export { contactSheet, diffPng } from "./core/images";

// --- Declarative screen cases (test/visual/<suite>/<case>/)
export { evaluateProbe, diffFrames, type Probe, type Range } from "./cases/probes";
export { evaluateMotions, type MotionSpec } from "./cases/motion";
export { discoverCases, loadCase, selectCases, type CaseSpec, type LoadedCase } from "./cases/case";
export { runCase, type CaseResult, type CheckResult } from "./cases/run-case";
