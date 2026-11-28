import type { KeyMapping } from "@abstractions/KeyMapping";
import type { CodeToInject } from "@abstractions/CodeToInject";
import type { IMemorySection } from "@abstractions/MemorySection";
import type { CodeInjectionFlow } from "@emu/abstractions/CodeInjectionFlow";
import type { KeyCodeSet } from "@emu/abstractions/IGenericKeyboardDevice";
import type { M6502CpuState } from "@common/messaging/EmuApi";

import { FrameTerminationMode } from "@emu/abstractions/FrameTerminationMode";
import { M6502MachineBase, M6502_FRAME_KINDS, type M6502CallFrame } from "@emu/machines/M6502MachineBase";

import { BareM6502, type M6502Variant } from "./bare";

/*
 * The bare 6502 machine as a machine host (`dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §7, step 5):
 * `M6502MachineBase` over the test-only core in `m6502-bare.c`, so the host side of a 6502 machine (the
 * register mirror, the call stack, step-over, a pushed return) is tested before a real machine exists.
 *
 * The registers read and write the core directly, so the host never holds a stale copy. What a real
 * machine has and this one does not (a screen, a keyboard, partitions, code injection) is stubbed.
 */
export class BareM6502Host extends M6502MachineBase {
  readonly machineId = "m6502-bare";
  readonly bare: BareM6502;

  constructor(variant: M6502Variant = "nmos") {
    super({});
    this.bare = new BareM6502(variant);
    this.cpuVariant = this.core.m6502BareGetCpuKind();
    this.baseClockFrequency = 1_000_000;
    this.hardReset();
    this.setTactsInFrame(20_000);
  }

  /** The core's exports; undefined while the base classes construct, before `bare` exists */
  private get core() {
    return this.bare?.x;
  }

  async setup(): Promise<void> {}

  // --- The register file is the core's
  override get pc(): number {
    return this.core ? this.core.m6502BareGetCpuPc() : 0;
  }
  override set pc(value: number) {
    this.core?.m6502BareSetCpuPc(value & 0xffff);
  }
  override get a(): number {
    return this.core ? this.core.m6502BareGetCpuA() : 0;
  }
  override set a(value: number) {
    this.core?.m6502BareSetCpuA(value);
  }
  override get x(): number {
    return this.core ? this.core.m6502BareGetCpuX() : 0;
  }
  override set x(value: number) {
    this.core?.m6502BareSetCpuX(value);
  }
  override get y(): number {
    return this.core ? this.core.m6502BareGetCpuY() : 0;
  }
  override set y(value: number) {
    this.core?.m6502BareSetCpuY(value);
  }
  override get s(): number {
    return this.core ? this.core.m6502BareGetCpuS() : 0;
  }
  override set s(value: number) {
    this.core?.m6502BareSetCpuS(value & 0xff);
  }
  override get p(): number {
    return this.core ? this.core.m6502BareGetCpuP() : 0x24;
  }
  override set p(value: number) {
    this.core?.m6502BareSetCpuP(value);
  }

  doReadMemory(address: number): number {
    return this.bare.ram[address & 0xffff];
  }

  doWriteMemory(address: number, value: number): void {
    this.bare.ram[address & 0xffff] = value & 0xff;
  }

  /** Runs to the end of a frame (the bare machine's frame is 20,000 cycles) through the in-core loop */
  executeMachineFrame(): FrameTerminationMode {
    do {
      this.core.m6502BareExecuteUntilStop(0x10000, 0, 0);
    } while (!this.core.m6502BareGetFrameCompleted());
    this.syncFromCore();
    this.frames++;
    this.frameCompleted = true;
    return FrameTerminationMode.Normal;
  }

  /** The core's time and flags, into the fields the base keeps */
  syncFromCore(): void {
    this.tacts = this.core.m6502BareGetCpuCycles();
    this.opStartAddress = this.core.m6502BareGetCpuOpStart();
    this.jammed = this.core.m6502BareGetCpuJammed() !== 0;
    this.irqLine = this.core.m6502BareGetCpuIrqLine() !== 0;
    this.nmiLine = this.core.m6502BareGetCpuNmiLine() !== 0;
    this.portDdr = this.core.m6502BareGetCpuPortDdr();
    this.portData = this.core.m6502BareGetCpuPortData();
  }

  override getCpuState(): M6502CpuState {
    this.syncFromCore();
    return super.getCpuState();
  }

  protected getShadowCallStack(): M6502CallFrame[] {
    const depth = this.core.m6502BareGetCallDepth();
    return Array.from({ length: depth }, (_, i) => {
      const word = this.core.m6502BareGetCallFrame(i) >>> 0;
      return { returnAddress: word & 0xffff, kind: M6502_FRAME_KINDS[(word >>> 16) & 0xff] ?? "jsr" };
    });
  }

  override getInterruptDepth(): number {
    return this.core.m6502BareGetInterruptDepth();
  }

  override markStepOutAddress(): void {
    const address = this.core.m6502BareGetStepOutAddress() >>> 0;
    this.stepOutAddress = address === 0xffffffff ? -1 : address;
  }

  // --- What a bare machine does not have
  get screenWidthInPixels(): number {
    return 0;
  }
  get screenHeightInPixels(): number {
    return 0;
  }
  renderInstantScreen(): Uint32Array {
    return new Uint32Array(0);
  }
  getPixelBuffer(): Uint32Array {
    return new Uint32Array(0);
  }
  getKeyCodeSet(): KeyCodeSet {
    return {};
  }
  getDefaultKeyMapping(): KeyMapping {
    return {};
  }
  setKeyStatus(): void {}
  emulateKeystroke(): void {}
  queueKeystroke(): void {}
  getKeyQueueLength(): number {
    return 0;
  }
  async getCodeInjectionFlow(): Promise<CodeInjectionFlow> {
    return [];
  }
  injectCodeToRun(_code: CodeToInject): number {
    return 0;
  }
  get64KFlatMemory(): Uint8Array {
    return this.bare.ram;
  }
  getMemoryPartition(): Uint8Array {
    return this.bare.ram;
  }
  getCurrentPartitions(): number[] {
    return [];
  }
  getSelectedRomPage(): number {
    return 0;
  }
  getSelectedRamBank(): number {
    return 0;
  }
  getCurrentPartitionLabels(): string[] {
    return [];
  }
  getRomFlags(): boolean[] {
    return [];
  }
  get isOsInitialized(): boolean {
    return true;
  }
  parsePartitionLabel(): number | undefined {
    return undefined;
  }
  getPartitionLabels(): Record<number, string> {
    return {};
  }
  getDisassemblySections(): IMemorySection[] {
    return [];
  }
}
