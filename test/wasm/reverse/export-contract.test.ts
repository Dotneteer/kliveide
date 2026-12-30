/*
 * The export contract (`dev/plans/REVERSE_DEBUGGING_PLAN.md` D7, Phase 1), on every WASM core:
 *
 * - every function export of every core has a class (`exportContract.ts`); a core with an export the
 *   contract does not know fails here, so a new input path cannot silently break replay;
 * - every `pure` and `debug` export really leaves the core's image alone: each is called on a running
 *   machine, with several argument sets, and the image (volatile statics excluded) must be unchanged.
 *   A `journaled` export is allowed to change it; a misclassified one shows up here.
 */
import { describe, expect, it } from "vitest";
import { classifyExport, unclassifiedExports } from "@emu/machines/reverse/exportContract";
import { readWasmLayout } from "@emu/machines/state/wasmLayout";
import { captureWasmImage } from "@emu/machines/state/wasmStateImage";
import { createSp48Session } from "../../harness/sp48";
import { createSp128Session } from "../../harness/sp128";
import { createTimexSession } from "../../harness/timex";
import { createZ88Session } from "../../harness/z88";
import { createZx81Session } from "../../harness/zx81";
import { createHtSession } from "../../harness/ht1080z";
import { createTvcSession } from "../../harness/tvc";
import { createEpSession } from "../../harness/enterprise";
import { createSamSession } from "../../harness/samcoupe";
import { createScSession } from "../../harness/southernCross";
import { createTec1Session } from "../../harness/tec1";
import { createTec1gSession } from "../../harness/tec1g";
import { createMbc2Session } from "../../harness/mbc2";
import { createRc2014Session, ECHO as RC2014_ECHO } from "../../harness/rc2014";
import { createSession as createNextSession } from "../../harness/zxnext";
import { bootMachineToBasic, createC64Machine } from "../../harness/c64/machine";
import { bootMachineToBasic as bootVic20, createVic20Machine } from "../../harness/vic20/machine";

type Runtime = { module: WebAssembly.Module; exports: Record<string, unknown> & { memory: WebAssembly.Memory } };

/** A machine of each core, booted and running something */
const CORES: [string, () => Promise<Runtime>][] = [
  [
    "sp48",
    async () => {
      const s = await createSp48Session();
      s.bootToBasic();
      return s.machine.wasmV2Runtime as unknown as Runtime;
    }
  ],
  [
    "timex",
    async () => {
      const s = await createTimexSession();
      s.bootToBasic();
      return s.machine.wasmV2Runtime as unknown as Runtime;
    }
  ],
  [
    "sp128",
    async () => {
      const s = await createSp128Session("sp128");
      s.runFrames(120);
      return s.machine.wasmV2Runtime as unknown as Runtime;
    }
  ],
  [
    "spp3e",
    async () => {
      const s = await createSp128Session("fdd1");
      s.runFrames(120);
      return s.machine.wasmV2Runtime as unknown as Runtime;
    }
  ],
  [
    "zxnext",
    async () => {
      const s = await createNextSession();
      await s.loadCode(`
      .org $8000
start:
      ld bc,$fffd
      ld a,7
      out (c),a
loop:
      inc a
      out ($fe),a
      nextreg $40,a
      ld ($c000),a
      jr loop
`);
      s.runFrames(5);
      return s.machine.wasmV2Runtime as unknown as Runtime;
    }
  ],
  [
    "z88",
    async () => {
      const s = await createZ88Session();
      s.runFrames(60);
      return s.machine.wasmV2Runtime as unknown as Runtime;
    }
  ],
  [
    "zx8081",
    async () => {
      const s = await createZx81Session();
      s.bootToBasic();
      return s.machine.wasmV2Runtime as unknown as Runtime;
    }
  ],
  [
    "ht1080z",
    async () => {
      const s = await createHtSession();
      s.bootToPrompt();
      return s.machine.wasmV2Runtime as unknown as Runtime;
    }
  ],
  [
    "tvc",
    async () => {
      const s = await createTvcSession({ model: "tvc64p" });
      s.bootToBasic();
      return s.machine.wasmV2Runtime as unknown as Runtime;
    }
  ],
  [
    "ep",
    async () => {
      const s = await createEpSession();
      s.bootToBasic();
      return s.machine.wasmV2Runtime as unknown as Runtime;
    }
  ],
  [
    "sam",
    async () => {
      const s = await createSamSession();
      s.bootToBasic();
      return s.machine.wasmV2Runtime as unknown as Runtime;
    }
  ],
  [
    "sc",
    async () => {
      const s = await createScSession();
      s.runFrames(40);
      return s.machine.wasmV2Runtime as unknown as Runtime;
    }
  ],
  [
    "tec1",
    async () => {
      const s = await createTec1Session();
      s.bootToPrompt();
      return s.machine.wasmV2Runtime as unknown as Runtime;
    }
  ],
  [
    "tec1g",
    async () => {
      const s = await createTec1gSession({ rom: "mon1b", nmi: "keypad", mon3: false });
      s.runFrames(40);
      return s.machine.wasmV2Runtime as unknown as Runtime;
    }
  ],
  [
    "rc2014",
    async () => {
      const s = await (await createRc2014Session()).bootSource(RC2014_ECHO);
      s.runFrames(10);
      return s.machine.wasmV2Runtime as unknown as Runtime;
    }
  ],
  [
    "mbc2",
    async () => {
      const s = (await createMbc2Session()).boot([0xdb, 0x01, 0x3c, 0x18, 0xfb]);
      s.runFrames(10);
      return s.machine.wasmV2Runtime as unknown as Runtime;
    }
  ],
  [
    "c64",
    async () => {
      const m = bootMachineToBasic(await createC64Machine());
      return m.runtime as unknown as Runtime;
    }
  ],
  [
    "vic20",
    async () => {
      const m = bootVic20(await createVic20Machine());
      return m.runtime as unknown as Runtime;
    }
  ]
];

/** The argument sets a pure or debug export is called with */
const ARGUMENT_SETS = [0, 1, 7, 0x4000, 0xffff];

/** The image without the C shadow stack, whose stale frames every call rewrites */
function image(coreId: string, runtime: Runtime): Uint8Array {
  const image = captureWasmImage(coreId, runtime.module, runtime.exports.memory.buffer).image;
  const stack = readWasmLayout(runtime.module)?.stack;
  if (stack) image.fill(0, stack.address, stack.address + stack.size);
  return image;
}

/**
 * The first byte where the images differ, or -1. The images are tens of MB (the Next's is 56 MB)
 * and nearly every call leaves them equal, so a native compare decides first: a JS byte loop over
 * every call made the Next case alone take about a minute and time out on CI runners.
 */
function firstDifference(a: Uint8Array, b: Uint8Array): number {
  if (Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength))) {
    return -1;
  }
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return i;
  return a.length === b.length ? -1 : Math.min(a.length, b.length);
}

describe("export contract", () => {
  it("leaves an unknown export unclassified (the check this test relies on)", () => {
    expect(unclassifiedExports("sp48", ["sp48GetFrames", "sp48FrobnicateWidget", "sp48ExecuteFrame"])).toEqual([
      "sp48FrobnicateWidget"
    ]);
    expect(classifyExport("sp48", "zxnextGetFrames")).toBeUndefined();
  });

  for (const [coreId, create] of CORES) {
    it(`${coreId}: every export is classified, and every pure or debug export leaves the image alone`, async () => {
      const runtime = await create();
      const names = WebAssembly.Module.exports(runtime.module)
        .filter((e) => e.kind === "function")
        .map((e) => e.name);
      expect(unclassifiedExports(coreId, names), `unclassified ${coreId} exports`).toEqual([]);
      expect(readWasmLayout(runtime.module)?.stack?.size, "the layout stamp's stack").toBeGreaterThan(0);

      const offenders: string[] = [];
      for (const name of names) {
        const cls = classifyExport(coreId, name);
        if (cls !== "pure" && cls !== "debug") continue;
        const fn = runtime.exports[name] as (...args: number[]) => unknown;
        let before = image(coreId, runtime);
        for (const value of ARGUMENT_SETS) {
          try {
            fn(...new Array(fn.length).fill(value));
          } catch {
            // --- A trap on a nonsense argument is not a state change
          }
          // --- An unchanged image is the next call's "before"; a changed one ends this export
          const after = image(coreId, runtime);
          const at = firstDifference(before, after);
          before = after;
          if (at >= 0) {
            offenders.push(`${name}(${value}) [${cls}] changed byte ${at}`);
            break;
          }
        }
      }
      expect(offenders, `${coreId} exports that change the image`).toEqual([]);
    }, 120_000);
  }
});
