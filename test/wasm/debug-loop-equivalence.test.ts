import { describe, expect, it } from "vitest";

import { DebugStepMode } from "@emu/abstractions/DebugStepMode";
import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import { DebugSupport } from "@emu/machines/DebugSupport";
import { connectConditionSupport } from "@emu/machines/conditionStore";
import { wasmDebugLoopOptions } from "@emu/machines/wasmDebugLoop";
import { createSp48Session } from "../harness/sp48";
import { createSp128Session } from "../harness/sp128";
import { createSession as createNextSession } from "../harness/zxnext";
import { createZ88Session, Z88_FLAT_RAM_LAYOUT } from "../harness/z88";
import { createZx81Session } from "../harness/zx81";
import { createTvcSession } from "../harness/tvc";
import { createEpSession } from "../harness/enterprise";
import { createSamSession } from "../harness/samcoupe";
import { createScSession } from "../harness/southernCross";
import { createTec1Session } from "../harness/tec1";
import { createTec1gSession } from "../harness/tec1g";
import { createMbc2Session } from "../harness/mbc2";
import { createRc2014Session } from "../harness/rc2014";
import { bootMachineToBasic, createC64Machine } from "../harness/c64/machine";
import { bootMachineToBasic as bootVic20, createVic20Machine } from "../harness/vic20/machine";

/**
 * The debugger's in-core loop decides exactly as the instruction-by-instruction loop does
 * (`dev/ai/wasm-core-debug.md` D13, T6).
 *
 * Each machine runs the same program twice, with the same breakpoints, through a sequence of continues,
 * step-overs and step-outs: once as the IDE runs it (in the core wherever it can), once instruction by
 * instruction (`wasmDebugLoopOptions.inCore = false`). Every stop must be the same: PC, registers and
 * T-states. The breakpoints: an execution breakpoint with a condition and one with a hit-count rule
 * (Phase 4a), memory-read, memory-write and port-read breakpoints, one of them with a hit-count rule
 * (Phase 4b), and a condition with a hit rule (Phase 4c: the core decides the conditions while false).
 */

type Machine = {
  pc: number;
  bc: number;
  af: number;
  sp: number;
  tacts: number;
  executionContext: {
    debugStepMode: DebugStepMode;
    frameTerminationMode: FrameTerminationMode;
    debugSupport?: DebugSupport;
  };
  executeMachineFrame(): FrameTerminationMode;
  markStepOutAddress(): void;
  wasmV2Runtime?: { exports: Record<string, (...args: number[]) => number> };
};

/**
 * A loop that calls a routine ten times, then counts its rounds and reads a port; `di` keeps it off
 * interrupt handlers
 */
function program(base: number, counter: number, di: boolean, port: number) {
  const code: number[] = [];
  const at = () => base + code.length;
  const word = (v: number) => code.push(v & 0xff, (v >> 8) & 0xff);
  code.push(di ? 0xf3 : 0xfb);
  const start = at();
  code.push(0x06, 0x0a); // ld b,10
  const loop = at();
  code.push(0xcd);
  const callAt = code.length;
  word(0); // call sub
  code.push(0x10, (loop - (at() + 2)) & 0xff); // djnz loop
  code.push(0x2a); word(counter); // ld hl,(counter)
  code.push(0x23); // inc hl
  code.push(0x22); word(counter); // ld (counter),hl
  code.push(0x01); word(port); // ld bc,port
  code.push(0xed, 0x78); // in a,(c)
  code.push(0x18, (start - (at() + 2)) & 0xff); // jr start
  const sub = at();
  code[callAt] = sub & 0xff;
  code[callAt + 1] = sub >> 8;
  code.push(0xc5, 0x78, 0x87, 0xc1, 0xc9); // push bc; ld a,b; add a,a; pop bc; ret
  return { code, start, loop, sub, entry: base };
}

type Setup = { machine: Machine; prefix: string; base: number; counter: number; di: boolean; port: number };

const MACHINES: Record<string, () => Promise<Setup>> = {
  sp48: async () => {
    const s = await createSp48Session();
    s.bootToBasic();
    return { machine: s.machine as unknown as Machine, prefix: "sp48", base: 0x8000, counter: 0x9000, di: false, port: 0x7ffe };
  },
  sp128: async () => {
    const s = await createSp128Session("sp128");
    s.runFrames(150);
    return { machine: s.machine as unknown as Machine, prefix: "sp128", base: 0x8000, counter: 0x9000, di: false, port: 0x7ffe };
  },
  spp3e: async () => {
    const s = await createSp128Session("nofdd");
    s.runFrames(150);
    return { machine: s.machine as unknown as Machine, prefix: "spp3e", base: 0x8000, counter: 0x9000, di: false, port: 0x7ffe };
  },
  zxnext: async () => {
    const s = await createNextSession();
    return { machine: s.machine as unknown as Machine, prefix: "zxnext", base: 0x8000, counter: 0x9000, di: true, port: 0x7ffe };
  },
  // --- A Pi streams a square wave routed to EAR: the port reads see bit 6 change (PI_I2S_AUDIO_PLAN §6)
  // --- One representative case per further Next artifact (`dev/ai/zxnext-models.md`, "Rules")
  "zxnext (ks2-30204)": async () => {
    const s = await createNextSession({ profile: "ks2-30204" });
    return { machine: s.machine as unknown as Machine, prefix: "zxnext", base: 0x8000, counter: 0x9000, di: true, port: 0x7ffe };
  },
  "zxnext (ks2-30303)": async () => {
    const s = await createNextSession({ profile: "ks2-30303" });
    return { machine: s.machine as unknown as Machine, prefix: "zxnext", base: 0x8000, counter: 0x9000, di: true, port: 0x7ffe };
  },
  "zxnext (ks3-30303)": async () => {
    const s = await createNextSession({ profile: "ks3-30303" });
    return { machine: s.machine as unknown as Machine, prefix: "zxnext", base: 0x8000, counter: 0x9000, di: true, port: 0x7ffe };
  },
  "zxnext (Pi I2S)": async () => {
    const s = await createNextSession();
    s.setNextReg(0xa2, 0xc1).piI2sConnect({ rate: 44_100, sample: (k) => (k % 40 < 20 ? [0x7fff, 0x7fff] : [-0x8000, -0x8000]) });
    return { machine: s.machine as unknown as Machine, prefix: "zxnext", base: 0x8000, counter: 0x9000, di: true, port: 0x7ffe };
  },
  z88: async () => {
    const s = await createZ88Session({ audioSampleRate: 44100 });
    const x = (s.machine as unknown as Machine).wasmV2Runtime!.exports;
    x.z88SetCom(Z88_FLAT_RAM_LAYOUT.COM);
    [Z88_FLAT_RAM_LAYOUT.SR0, Z88_FLAT_RAM_LAYOUT.SR1, Z88_FLAT_RAM_LAYOUT.SR2, Z88_FLAT_RAM_LAYOUT.SR3].forEach((b, i) =>
      x.z88SetSr(i, b)
    );
    return { machine: s.machine as unknown as Machine, prefix: "z88", base: 0x8000, counter: 0x9000, di: true, port: 0xffb2 };
  },
  zx81: async () => {
    const s = await createZx81Session();
    s.bootToBasic();
    return { machine: s.machine as unknown as Machine, prefix: "zx8081", base: 0x6000, counter: 0x6200, di: true, port: 0xfffe };
  },
  // --- The program and its counter in video RAM (page 2, port 02h = 50h): every opcode fetch and
  // --- counter access is clock-stretched by its half-T phase (`src/emu/machines/tvc/wasm/README.md`,
  // --- "The clock stretch")
  tvc: async () => {
    const s = await createTvcSession();
    s.runFrames(20);
    s.wasm.tvcWritePort(0x02, 0x50);
    return { machine: s.machine as unknown as Machine, prefix: "tvc", base: 0x8000, counter: 0x9000, di: true, port: 0x0058 };
  },
  // --- The program and its counter in video RAM (page 2 = segment FCh) and the port NICK's (80h): every
  // --- fetch, counter access and port read is held for NICK's slot grid
  ep: async () => {
    const s = await createEpSession();
    s.runFrames(20);
    s.wasm.epWritePort(0xb2, 0xfc);
    return { machine: s.machine as unknown as Machine, prefix: "ep", base: 0x8000, counter: 0x9000, di: true, port: 0x0080 };
  },
  // --- The program and its counter in internal RAM (page 1 at 8000h, HMPR = 1), and the port the ASIC's
  // --- (F9h, STATUS): every fetch, counter access and port read waits on the ASIC's contention
  sam: async () => {
    const s = await createSamSession();
    s.runFrames(20);
    s.wasm.samWritePort(0x00fb, 0x01);
    return { machine: s.machine as unknown as Machine, prefix: "sam", base: 0x8000, counter: 0x9000, di: true, port: 0x00f9 };
  },
  // --- The program, its stack and its counter in the 8K of RAM (2000h-3FFFh), and the keypad's port (86h); the board
  // has no interrupt source
  sc: async () => {
    const s = await createScSession();
    s.runFrames(20);
    return { machine: s.machine as unknown as Machine, prefix: "sc", base: 0x2800, counter: 0x3000, di: true, port: 0x0086 };
  },
  // --- The program, its stack and its counter in MON-1B's 2K of RAM (0800h-0FFFh), and the keypad's port (00h); the
  // board has no maskable interrupt source
  tec1: async () => {
    const s = await createTec1Session({ model: "tec1d" });
    s.runFrames(20);
    return { machine: s.machine as unknown as Machine, prefix: "tec1", base: 0x0a00, counter: 0x0e00, di: true, port: 0x0000 };
  },
  // --- The program and its counter in RAM bank 0 under MON-1B (0A00h, 0E00h), and port 03h, the system input
  // --- (`dev/plans/TEC1G_PLAN.md` §6); the board has no maskable interrupt source without a card
  tec1g: async () => {
    const s = await createTec1gSession({ rom: "mon1b", nmi: "keypad", mon3: false });
    s.runFrames(20);
    return { machine: s.machine as unknown as Machine, prefix: "tec1g", base: 0x0a00, counter: 0x0e00, di: true, port: 0x0003 };
  },
  // --- The program and its counter in the RAM, and the port of the 68B50's data; nothing interrupts
  rc2014: async () => {
    const s = await createRc2014Session({ rom: [0x18, 0xfe] });
    s.runFrames(2);
    return { machine: s.machine as unknown as Machine, prefix: "rc2014", base: 0x9000, counter: 0xa000, di: true, port: 0x0081 };
  },
  // --- The program and its counter in the common bank, and the port SERIAL RX (01h); nothing interrupts
  mbc2: async () => {
    const s = (await createMbc2Session()).boot([0x18, 0xfe]);
    s.runFrames(2);
    return { machine: s.machine as unknown as Machine, prefix: "mbc2", base: 0x9000, counter: 0xa000, di: true, port: 0x0001 };
  }
};

type Stop = { action: string; pc: number; bc: number; af: number; sp: number; tacts: number; decision?: number };

/** Runs a debugger action to its stop, as the controller does */
function debug(m: Machine, action: "continue" | "stepOver" | "stepOut"): void {
  const ctx = m.executionContext;
  if (action === "stepOut") m.markStepOutAddress();
  ctx.frameTerminationMode = FrameTerminationMode.DebugEvent;
  ctx.debugStepMode =
    action === "continue" ? DebugStepMode.StopAtBreakpoint : action === "stepOver" ? DebugStepMode.StepOver : DebugStepMode.StepOut;
  try {
    for (let frames = 0; m.executeMachineFrame() !== FrameTerminationMode.DebugEvent; frames++) {
      if (frames > 200) throw new Error(`no stop after 200 frames (${action}, PC $${m.pc.toString(16)})`);
    }
  } finally {
    ctx.frameTerminationMode = FrameTerminationMode.Normal;
    ctx.debugStepMode = DebugStepMode.NoDebug;
  }
}

async function stops(id: string, inCore: boolean): Promise<Stop[]> {
  const { machine: m, prefix, base, counter, di, port } = await MACHINES[id]();
  const w = m.wasmV2Runtime!.exports;
  const p = program(base, counter, di, port);
  p.code.forEach((v, i) => w[`${prefix}WriteMemory`](base + i, v));
  w[`${prefix}WriteMemory`](counter, 0);
  w[`${prefix}WriteMemory`](counter + 1, 0);
  m.pc = p.entry;
  m.sp = base - 0x100;

  const ds = new DebugSupport(undefined, []);
  connectConditionSupport(ds, m as never);
  m.executionContext.debugSupport = ds;
  // --- Once per round: the routine's call with B = 3
  ds.addBreakpoint({ address: p.sub, exec: true, condition: "B == 3" });
  // --- Every third time the outer loop starts
  ds.addBreakpoint({ address: p.start, exec: true, hitMode: "every", hitCount: 3 });
  // --- A condition with a hit rule, decided in the core while false (Phase 4c): every other pass with B < 4
  ds.addBreakpoint({ address: p.loop, exec: true, condition: "B < 4", hitMode: "every", hitCount: 2 });
  // --- Every other read of the round counter, every write of its high byte, the port's every read
  ds.addBreakpoint({ address: counter, memoryRead: true, hitMode: "every", hitCount: 2 });
  ds.addBreakpoint({ address: counter + 1, memoryWrite: true });
  ds.addBreakpoint({ address: port, ioRead: true });

  wasmDebugLoopOptions.inCore = inCore;
  const out: Stop[] = [];
  // --- `decision`: the stop policy's last decision point, which an access stop reports as its instruction
  const record = (action: string) =>
    out.push({ action, pc: m.pc, bc: m.bc, af: m.af, sp: m.sp, tacts: m.tacts, decision: ds.lastDecisionPc });
  const actions: ("continue" | "stepOver" | "stepOut")[] = [
    "continue", "continue", "continue", "stepOver", "stepOver", "stepOut", "continue",
    "stepOver", "stepOver", "stepOver", "continue", "stepOut", "continue", "continue"
  ];
  try {
    for (const action of actions) {
      debug(m, action);
      record(action);
    }
  } finally {
    wasmDebugLoopOptions.inCore = true;
  }
  return out;
}

describe("debug loop: in the core = instruction by instruction", () => {
  for (const id of Object.keys(MACHINES)) {
    it(id, async () => {
      const inCore = await stops(id, true);
      const perInstruction = await stops(id, false);
      expect(inCore).toEqual(perInstruction);
      // --- The program reached both breakpoints and the steps moved
      expect(new Set(inCore.map((s) => s.pc)).size).toBeGreaterThan(3);
    });
  }
});

/*
 * The 6502 machines (COMMODORE_PLAN.md Phase 7a): the same session on a 6502 program, with the same kinds of
 * breakpoints. A 6502 has no ports, so the third access breakpoint reads an I/O register as memory (CIA1's port
 * B on the C64, VIA2's port A on the VIC-20). Interrupts stay on: the KERNAL's raster IRQ runs between the program's instructions.
 */
type M6502Machine = {
  pc: number;
  a: number;
  x: number;
  y: number;
  s: number;
  p: number;
  tacts: number;
  executionContext: Machine["executionContext"];
  executeMachineFrame(): FrameTerminationMode;
  markStepOutAddress(): void;
  doWriteMemory(address: number, value: number): void;
};

type M6502Setup = { machine: M6502Machine; base: number; counter: number; io: number };

const M6502_MACHINES: Record<string, () => Promise<M6502Setup>> = {
  c64: async () => {
    const machine = bootMachineToBasic(await createC64Machine());
    return { machine: machine as unknown as M6502Machine, base: 0xc000, counter: 0xc100, io: 0xdc01 };
  },
  // --- VIA2's port A, the keyboard's rows
  vic20: async () => {
    const machine = bootVic20(await createVic20Machine());
    return { machine: machine as unknown as M6502Machine, base: 0x1400, counter: 0x1500, io: 0x9121 };
  }
};

/** A loop that calls a routine ten times, then counts its rounds and reads an I/O register */
function program6502(base: number, counter: number, io: number) {
  const code: number[] = [];
  const at = () => base + code.length;
  const word = (v: number) => code.push(v & 0xff, (v >> 8) & 0xff);
  code.push(0x58); // cli
  const start = at();
  code.push(0xa2, 0x0a); // ldx #10
  const loop = at();
  code.push(0x20);
  const callAt = code.length;
  word(0); // jsr sub
  code.push(0xca); // dex
  code.push(0xd0, (loop - (at() + 2)) & 0xff); // bne loop
  code.push(0xee); word(counter); // inc counter
  code.push(0xd0, 0x03); // bne skip
  code.push(0xee); word(counter + 1); // inc counter+1
  code.push(0xad); word(io); // skip: lda io
  code.push(0x4c); word(start); // jmp start
  const sub = at();
  code[callAt] = sub & 0xff;
  code[callAt + 1] = sub >> 8;
  code.push(0x8a, 0x0a, 0x48, 0x68, 0x60); // txa; asl a; pha; pla; rts
  return { code, start, loop, sub, entry: base };
}

type Stop6502 = { action: string; pc: number; a: number; x: number; y: number; s: number; p: number; tacts: number; decision?: number };

async function stops6502(id: string, inCore: boolean): Promise<Stop6502[]> {
  const { machine: m, base, counter, io } = await M6502_MACHINES[id]();
  const p = program6502(base, counter, io);
  p.code.forEach((v, i) => m.doWriteMemory(base + i, v));
  m.doWriteMemory(counter, 0);
  m.doWriteMemory(counter + 1, 0);
  m.pc = p.entry;

  const ds = new DebugSupport(undefined, []);
  connectConditionSupport(ds, m as never);
  m.executionContext.debugSupport = ds;
  ds.addBreakpoint({ address: p.sub, exec: true, condition: "X == 3" });
  ds.addBreakpoint({ address: p.start, exec: true, hitMode: "every", hitCount: 3 });
  ds.addBreakpoint({ address: p.loop, exec: true, condition: "X < 4", hitMode: "every", hitCount: 2 });
  ds.addBreakpoint({ address: counter, memoryRead: true, hitMode: "every", hitCount: 2 });
  ds.addBreakpoint({ address: counter + 1, memoryWrite: true });
  ds.addBreakpoint({ address: io, memoryRead: true });

  wasmDebugLoopOptions.inCore = inCore;
  const out: Stop6502[] = [];
  const record = (action: string) =>
    out.push({ action, pc: m.pc, a: m.a, x: m.x, y: m.y, s: m.s, p: m.p, tacts: m.tacts, decision: ds.lastDecisionPc });
  const actions: ("continue" | "stepOver" | "stepOut")[] = [
    "continue", "continue", "continue", "stepOver", "stepOver", "stepOut", "continue",
    "stepOver", "stepOver", "stepOver", "continue", "stepOut", "continue", "continue"
  ];
  try {
    for (const action of actions) {
      debug(m as unknown as Machine, action);
      record(action);
    }
  } finally {
    wasmDebugLoopOptions.inCore = true;
  }
  return out;
}

describe("debug loop on the 6502 machines: in the core = instruction by instruction", () => {
  for (const id of Object.keys(M6502_MACHINES)) {
    it(id, async () => {
      const inCore = await stops6502(id, true);
      const perInstruction = await stops6502(id, false);
      expect(inCore).toEqual(perInstruction);
      expect(new Set(inCore.map((s) => s.pc)).size).toBeGreaterThan(3);
    });
  }
});
