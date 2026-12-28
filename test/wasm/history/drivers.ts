import { createSp128Session, type Sp128SessionModel, type Sp128SessionOptions } from "../../harness/sp128";
import { createSp48Session } from "../../harness/sp48";
import { createTimexSession, type TimexSessionOptions } from "../../harness/timex";
import { createZ88Session } from "../../harness/z88";
import { createZx81Session } from "../../harness/zx81";
import { createHtSession } from "../../harness/ht1080z";
import { createTvcSession } from "../../harness/tvc";
import type { HistoryCoreDriver, HistoryTestMachine } from "./historyCoreSuite";

/*
 * The history suite's drivers (`historyCoreSuite.ts`): each core's harness session behind the one
 * shape the suite drives.
 */

type Session = {
  machine: unknown;
  poke(address: number, bytes: number[]): unknown;
  peek(address: number): number;
  step(count: number): unknown;
  runFrames(count: number): unknown;
};

/**
 * @param s The harness session
 * @param prefix The core's `…GetCpuPrefix` export: a Spectrum frame may end after a prefix byte
 *   (trap T1), so a step runs on until no prefix is pending
 */
function driver(s: Session, prefix: string): HistoryCoreDriver {
  const pending = () =>
    (s.machine as { wasmV2Runtime: { exports: Record<string, () => number> } }).wasmV2Runtime.exports[prefix]() !== 0;
  return {
    machine: s.machine as HistoryTestMachine,
    poke: (address, bytes) => void s.poke(address, Array.from(bytes)),
    peek: (address) => s.peek(address),
    step: (count) => {
      for (let i = 0; i < count; i++) {
        s.step(1);
        while (pending()) s.step(1);
      }
    },
    runFrames: (count) => void s.runFrames(count)
  };
}

export async function sp48Driver(): Promise<HistoryCoreDriver> {
  return driver(await createSp48Session(), "sp48GetCpuPrefix");
}

export async function timexDriver(options: TimexSessionOptions = {}): Promise<HistoryCoreDriver> {
  return driver(await createTimexSession(options), "sp48GetCpuPrefix");
}

export async function sp128Driver(model: Sp128SessionModel, options: Sp128SessionOptions = {}): Promise<HistoryCoreDriver> {
  const prefix = model === "sp128" || model === "pentagon" || model === "scorpion" ? "sp128GetCpuPrefix" : "spp3eGetCpuPrefix";
  return driver(await createSp128Session(model, options), prefix);
}

/** The Z88 with the whole 64K mapped to internal RAM (the harness's flat layout) */
export async function z88Driver(): Promise<HistoryCoreDriver> {
  const s = await createZ88Session();
  s.mapFlatRam();
  return driver(s, "z88GetCpuPrefix");
}

export async function zx8081Driver(machineId: "zx80" | "zx81" = "zx81"): Promise<HistoryCoreDriver> {
  return driver(await createZx81Session({ machineId }), "zx8081GetCpuPrefix");
}

/** The HT-1080Z (Series II) at its `>` prompt */
export async function ht1080zDriver(model = "ht1080z-s2"): Promise<HistoryCoreDriver> {
  return driver((await createHtSession({ model })).bootToPrompt(), "ht1080zGetCpuPrefix");
}

/** The Videoton TVC (the 64K+ by default) at BASIC's prompt */
export async function tvcDriver(model = "tvc64p"): Promise<HistoryCoreDriver> {
  return driver((await createTvcSession({ model })).bootToBasic(), "tvcGetCpuPrefix");
}

/** The Enterprise (the 128 by default) at IS-BASIC's prompt */
export async function epDriver(model: "ep128" | "ep64" = "ep128"): Promise<HistoryCoreDriver> {
  const { createEpSession } = await import("../../harness/enterprise");
  return driver((await createEpSession({ model })).bootToBasic(), "epGetCpuPrefix");
}

/**
 * The SAM Coupé (the 512K by default) at SAM BASIC's editor. A SAM frame starts at the frame interrupt
 * (`samMachineInfo.ts`), so the driver steps past the interrupt's pulse, to where interrupts are on
 * again: the suite's first instruction must not be an interrupt.
 */
/** The Southern Cross at the monitor, scanning its display and waiting for a key */
export async function scDriver(): Promise<HistoryCoreDriver> {
  const { createScSession } = await import("../../harness/southernCross");
  return driver((await createScSession()).runFrames(40), "scGetCpuPrefix");
}

export async function tec1Driver(): Promise<HistoryCoreDriver> {
  const { createTec1Session } = await import("../../harness/tec1");
  return driver((await createTec1Session({ model: "tec1d" })).runFrames(40), "tec1GetCpuPrefix");
}

/** The TEC-1G with MON-1B (shipped, so CI needs no MON3), scanning its display */
export async function tec1gDriver(): Promise<HistoryCoreDriver> {
  const { createTec1gSession } = await import("../../harness/tec1g");
  return driver((await createTec1gSession({ rom: "mon1b", nmi: "keypad", mon3: false })).runFrames(40), "tec1gGetCpuPrefix");
}

/** The RC2014 running a ROM program that polls the serial chip */
export async function rc2014Driver(): Promise<HistoryCoreDriver> {
  const { createRc2014Session, ECHO } = await import("../../harness/rc2014");
  return driver((await (await createRc2014Session()).bootSource(ECHO)).runFrames(10), "rc2014GetCpuPrefix");
}

/** The Z80-MBC2 running a program IOS booted, which polls the serial line */
export async function mbc2Driver(): Promise<HistoryCoreDriver> {
  const { createMbc2Session } = await import("../../harness/mbc2");
  return driver((await createMbc2Session()).boot([0xdb, 0x01, 0x3c, 0x18, 0xfb]).runFrames(10), "mbc2GetCpuPrefix");
}

export async function samDriver(model: "sam512" | "sam256" = "sam512"): Promise<HistoryCoreDriver> {
  const { createSamSession } = await import("../../harness/samcoupe");
  const s = (await createSamSession({ model })).bootToBasic();
  for (let i = 0; i < 100_000 && !(s.wasm.samGetFrameTacts() > 2000 && s.machine.iff1); i++) s.step(1);
  return driver(s, "samGetCpuPrefix");
}
