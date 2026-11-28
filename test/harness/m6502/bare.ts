import { readFileSync } from "node:fs";

/*
 * The bare 6502 machine from TypeScript (`test/harness/m6502/m6502-bare.c`): 64K of RAM, one core, a
 * bus log. See this folder's README.md.
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildM6502BareWasm } = require("../../../dev/scripts/build-m6502-bare-wasm.cjs");

/** The family members, as `m6502.h` numbers them */
export const M6502_VARIANT = { nmos: 0, m6510: 1, m8500: 2, m8502: 3, m7501: 4 } as const;
export type M6502Variant = keyof typeof M6502_VARIANT;

/** Status register bits */
export const FLAG = { C: 0x01, Z: 0x02, I: 0x04, D: 0x08, B: 0x10, U: 0x20, V: 0x40, N: 0x80 } as const;

/** One logged bus cycle */
export type BusCycle = {
  address: number;
  value: number;
  read: boolean;
  sync: boolean;
  dummy: boolean;
  /** RDY held this read: it repeats in the next cycle */
  held: boolean;
};

export type CpuRegisters = { pc: number; a: number; x: number; y: number; s: number; p: number };

type BareExports = {
  memory: WebAssembly.Memory;
  [name: string]: any;
};

let compiled: WebAssembly.Module | undefined;

function module(): WebAssembly.Module {
  if (!compiled) {
    const { output } = buildM6502BareWasm();
    compiled = new WebAssembly.Module(readFileSync(output));
  }
  return compiled;
}

export class BareM6502 {
  readonly x: BareExports;
  private memoryView!: Uint8Array;

  constructor(variant: M6502Variant = "nmos") {
    this.x = new WebAssembly.Instance(module(), {}).exports as BareExports;
    this.x.m6502BareInit(M6502_VARIANT[variant]);
    this.refreshViews();
  }

  private refreshViews(): void {
    this.memoryView = new Uint8Array(this.x.memory.buffer, this.x.m6502BareMemory(), 0x10000);
  }

  /** The machine's 64K of RAM (a live view) */
  get ram(): Uint8Array {
    return this.memoryView;
  }

  load(address: number, bytes: ArrayLike<number>): void {
    this.ram.set(Array.from(bytes), address);
  }

  /** Sets the registers; the opcode fetch at `pc` becomes the pending bus request */
  setState(state: CpuRegisters): void {
    this.x.m6502BareSetState(state.pc, state.a, state.x, state.y, state.s, state.p);
  }

  get registers(): CpuRegisters {
    return {
      pc: this.x.m6502BareGetPc(),
      a: this.x.m6502BareGetA(),
      x: this.x.m6502BareGetX(),
      y: this.x.m6502BareGetY(),
      s: this.x.m6502BareGetS(),
      p: this.x.m6502BareGetP()
    };
  }

  get jammed(): boolean {
    return this.x.m6502BareGetJammed() !== 0;
  }

  /** The pending request is an opcode fetch (the CPU is at an instruction boundary) */
  get atFetch(): boolean {
    return this.x.m6502BareGetSync() !== 0;
  }

  /** The address of the pending bus request */
  get pendingAddress(): number {
    return this.x.m6502BareGetAddr();
  }

  get opStart(): number {
    return this.x.m6502BareGetOpStart();
  }

  get cycles(): number {
    return this.x.m6502BareGetCycles();
  }

  get portDdr(): number {
    return this.x.m6502BareGetPortDdr();
  }

  get portData(): number {
    return this.x.m6502BareGetPortData();
  }

  reset(): void {
    this.x.m6502BareReset();
  }

  set irq(on: boolean) {
    this.x.m6502BareSetIrq(on ? 1 : 0);
  }

  set nmi(on: boolean) {
    this.x.m6502BareSetNmi(on ? 1 : 0);
  }

  set rdy(on: boolean) {
    this.x.m6502BareSetRdy(on ? 1 : 0);
  }

  set so(on: boolean) {
    this.x.m6502BareSetSo(on ? 1 : 0);
  }

  /** The levels the machine puts on the port's connected input pins */
  set portIn(levels: number) {
    this.x.m6502BareSetPortIn(levels);
  }

  setMagic(ane: number, lxa: number): void {
    this.x.m6502BareSetMagic(ane, lxa);
  }

  /** Starts (and clears) the bus log */
  startLog(): void {
    this.x.m6502BareSetLog(1);
  }

  stopLog(): void {
    this.x.m6502BareSetLog(0);
  }

  /** The bus cycles logged since `startLog` */
  get log(): BusCycle[] {
    const count = this.x.m6502BareLogCount();
    const buffer = this.x.memory.buffer;
    const addresses = new Uint16Array(buffer, this.x.m6502BareLogAddress(), count);
    const data = new Uint8Array(buffer, this.x.m6502BareLogData(), count);
    const flags = new Uint8Array(buffer, this.x.m6502BareLogFlags(), count);
    return Array.from({ length: count }, (_, i) => ({
      address: addresses[i],
      value: data[i],
      read: (flags[i] & 1) !== 0,
      sync: (flags[i] & 2) !== 0,
      dummy: (flags[i] & 4) !== 0,
      held: (flags[i] & 8) !== 0
    }));
  }

  /** Runs bus cycles: each serves the pending request, then ticks the CPU */
  run(cycles = 1): void {
    this.x.m6502BareRun(cycles);
  }

  /** Runs to the end of the current instruction: until the pending request is the next opcode fetch */
  step(maxCycles = 64): number {
    let cycles = 0;
    do {
      this.run(1);
      cycles++;
    } while (!this.atFetch && cycles < maxCycles);
    return cycles;
  }

  /** Runs until an instruction jumps to itself; returns false when `maxCycles` pass first */
  runToTrap(maxCycles: number): boolean {
    return this.x.m6502BareRunToTrap(maxCycles) !== 0;
  }
}
