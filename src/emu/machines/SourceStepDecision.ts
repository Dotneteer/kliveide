import type { CallableDebugInfo, SourceLevelDebugInfo, StatementDebugInfo } from "@abstractions/CompilerInfo";
import type {
  CallableFrameInfo,
  CallSiteDebugInfo,
  CodebankDebugInfo,
  SourceActivationInfo,
  SourceReturnRegisters,
  StackedBankCallInfo
} from "@abstractions/SourceDebugInfo";

/**
 * Source-level stepping (`dev/ai/kbasic/compiler.md`, "Guarantees" and "Source-level debugging as built"): steps one statement
 * at a time, over and out of calls, using a compiler's `SourceLevelDebugInfo` and its extensions.
 *
 * Everything here is a plain function over plain data, so it runs the same in every machine and is
 * testable without one. `shouldStopAtDebugPoint` (`DebugStepDecision.ts`) calls
 * `shouldStopAtSourceStep` after each instruction while a source step is in progress; breakpoints
 * are checked before it and always win.
 *
 * **Activations, not routines.** Stepping over and out is about activations — one execution of the
 * main program, of a routine, or of a local subroutine (`local` calls) — located on the stack by the frame
 * locator (`locateActivations`, §10.2.2). The compiler guarantees what makes that possible: the
 * same SP at every statement entry of an activation (G4), every user call a recorded call site
 * (G5), results in registers at the `ret` (G6).
 *
 * **Cheap per instruction.** Most instructions are neither a statement entry nor a call's return
 * address, and for those the decision is two map lookups; SP is read only when one matches.
 *
 * **Banked code** (CODEBANK, plan §9.4, §10.4). Banks share the window's addresses, so there an
 * address names code only together with its partition (the 8K page). The index keys everything in
 * a banked 8K slot by `(partition, address)` and everything else by address, so a program without
 * banked code pays nothing; PC's partition is read only when PC is in a banked slot. On the stack, a
 * cross-bank callee's return slot holds the far-return entry; the frame locator takes the real
 * return address and the caller's bank from the far-call runtime's shadow stack.
 */

// =================================================================================================
// The debug-info index

/** A machine as the frame locator reads it: registers and memory at the moment of the question. */
export type MachineView = {
  pc: number;
  sp: number;
  ix: number;
  readWord: (address: number) => number;
  /** Reads a byte (the far-call runtime's current bank, CODEBANK §9.4). */
  readByte?: (address: number) => number;
  /** The memory partition an address is in (an 8K page on the Next): which bank's code runs there. */
  partitionOf?: (address: number) => number | undefined;
  /** Interrupt handlers running now (§10.2.7): a step begun inside one may stop in it. */
  interruptDepth?: number;
};

/**
 * The lookups a source step needs, built once per debug-info version: statement entries, the
 * statement at any address, call sites by return address, and the callable at any address.
 */
export class SourceDebugIndex {
  readonly statements: StatementDebugInfo[];
  readonly callables: CallableDebugInfo[];
  readonly frames: CallableFrameInfo[];
  readonly mainIndex: number;
  readonly mainBaselineSymbol: number;
  /** A frame pointer kept in memory (sccz80's debug frames): the word read in place of IX. */
  readonly framePointerAddress?: number;
  /** CODEBANK: the window and the far-call runtime (undefined without banked code). */
  readonly codebank?: CodebankDebugInfo;
  /** A banked call that keeps the caller's partition on the stack. */
  readonly stackedBankCall?: StackedBankCallInfo;
  /** No callable keeps a frame pointer, and the stack may be unaligned. */
  readonly frameless: boolean;
  private readonly entries = new Map<number, number>();
  private readonly returnSites = new Map<number, CallSiteDebugInfo>();
  private readonly mapStarts: number[];
  private readonly mapStatements: number[];
  /** Per partition: the banked code's address map (starts and statements). */
  private readonly bankedMaps = new Map<number, { starts: number[]; statements: number[] }>();
  private readonly callableRanges: { start: number; end: number; index: number; partition?: number }[];
  /** The 8K slots (address >> 13) that hold banked code: there an address needs its partition. */
  private readonly bankedSlots = new Uint8Array(8);

  /**
   * `justMyCode` (plan §10.12, the default): the standard library's statements are not statements
   * here — no entries, no statement at their addresses, their call sites belong to no statement — so
   * stepping, the frame locator and the statement tracker run through library code as through the
   * runtime. Off, library statements are stops like the user's.
   */
  constructor(
    readonly info: SourceLevelDebugInfo,
    readonly justMyCode = true
  ) {
    this.statements = info.statements;
    this.callables = info.callables;
    const ext = info.extensions;
    const libraryFiles = new Set(justMyCode ? (ext?.libraryFiles ?? []) : []);
    const hidden = (statement: number) => statement >= 0 && libraryFiles.has(info.statements[statement]?.fileIndex);
    this.frames = ext?.frames ?? [];
    this.mainIndex = Math.max(
      0,
      info.callables.findIndex((c) => c.kind === "entrypoint")
    );
    this.mainBaselineSymbol = ext?.mainBaselineSymbol ?? 0;
    this.framePointerAddress = ext?.framePointerAddress;
    // --- The banked slots: the CODEBANK window, and any 8K slot a partitioned statement starts in
    this.codebank = ext?.codebank;
    this.stackedBankCall = ext?.stackedBankCall;
    this.frameless = ext?.frameless === true;
    const cb = this.codebank;
    if (cb) for (let a = cb.window; a < cb.window + cb.windowSize; a += 0x2000) this.bankedSlots[(a >> 13) & 7] = 1;
    for (const s of info.statements) if (s.partition !== undefined) this.bankedSlots[(s.startAddress >> 13) & 7] = 1;

    for (const s of info.statements) {
      if (s.endAddress > s.startAddress && !hidden(s.index)) this.entries.set(this.key(s.startAddress, s.partition), s.index);
    }
    for (const site of ext?.callSites ?? []) {
      this.returnSites.set(this.key(site.returnAddress, site.partition), hidden(site.statementIndex) ? { ...site, statementIndex: -1 } : site);
    }
    this.mapStarts = info.addressToStatement.map(([a]) => a);
    this.mapStatements = info.addressToStatement.map(([, s]) => (hidden(s) ? -1 : s));
    for (const p of info.partitionedAddressMap ?? []) {
      this.bankedMaps.set(p.partition, {
        starts: p.addressToStatement.map(([a]) => a),
        statements: p.addressToStatement.map(([, s]) => (hidden(s) ? -1 : s))
      });
    }
    this.callableRanges = this.frames
      .map((f) => ({ start: f.startAddress, end: f.endAddress, index: f.callableIndex, ...(f.partition !== undefined ? { partition: f.partition } : {}) }))
      .sort((a, b) => a.start - b.start);
  }

  /** Whether `address` is in an 8K slot that holds banked code: there it names code only with its partition. */
  isBanked(address: number): boolean {
    return this.bankedSlots[(address >> 13) & 7] === 1;
  }

  /**
   * The map key of an address: the address itself outside the banked slots; inside them the address
   * qualified by its partition (-1, which nothing has, when the partition is unknown).
   */
  private key(address: number, partition: number | undefined): number {
    if (!this.isBanked(address)) return address;
    return partition === undefined ? -1 : (partition + 1) * 0x10000 + address;
  }

  private trackedCache?: number[];

  /**
   * Every CPU address `entryAt` or `returnSiteAt` can answer for - statement entries and call-site
   * return addresses, in any partition. The statement tracker and a source step act nowhere else
   * (`shouldStopAtSourceStep` returns at once elsewhere), so a debug loop running in the core stops at
   * these and lets them decide (`dev/ai/wasm-core-debug.md` D13).
   * Read from the debug info rather than the maps' keys: a banked statement of unknown partition is keyed
   * by no address at all. A superset is harmless - the decision at a stop is the TypeScript one.
   */
  trackedAddresses(): readonly number[] {
    if (!this.trackedCache) {
      const addresses = new Set<number>();
      for (const s of this.info.statements) addresses.add(s.startAddress & 0xffff);
      for (const site of this.info.extensions?.callSites ?? []) addresses.add(site.returnAddress & 0xffff);
      this.trackedCache = [...addresses];
    }
    return this.trackedCache;
  }

  /** The statement whose entry is `address` (in `partition`, for banked code), or -1. */
  entryAt(address: number, partition?: number): number {
    return this.entries.get(this.key(address, partition)) ?? -1;
  }

  /** The call site whose return address is `address` (in `partition`, for banked code), if any. */
  returnSiteAt(address: number, partition?: number): CallSiteDebugInfo | undefined {
    return this.returnSites.get(this.key(address, partition));
  }

  /** The statement whose code holds `address` (in `partition`, for banked code), or -1 (runtime, glue). */
  statementAt(address: number, partition?: number): number {
    let starts = this.mapStarts;
    let statements = this.mapStatements;
    if (this.isBanked(address)) {
      const banked = partition === undefined ? undefined : this.bankedMaps.get(partition);
      if (!banked) return -1;
      starts = banked.starts;
      statements = banked.statements;
    }
    let lo = 0;
    let hi = starts.length - 1;
    let found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (starts[mid] <= address) {
        found = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return found < 0 ? -1 : statements[found];
  }

  /** The callable whose code (prologue and epilogue included) holds `address` (in `partition`, for banked code), if any. */
  callableAt(address: number, partition?: number): number | undefined {
    const banked = this.isBanked(address);
    for (const r of this.callableRanges) {
      if (address >= r.start && address < r.end && (!banked || this.rangePartition(r, address) === partition)) return r.index;
    }
    return undefined;
  }

  /**
   * The partition a routine's code at `address` is in. A routine carries its start's partition; in a
   * 16K window whose banks are two 8K pages (the Next), code past the second slot's start is in the
   * bank's second page, which the CODEBANK bank table names.
   */
  private rangePartition(r: { start: number; partition?: number }, address: number): number | undefined {
    const cb = this.codebank;
    if (r.partition === undefined || !cb) return r.partition;
    const startSlot = (r.start - cb.window) >> 13;
    const slot = (address - cb.window) >> 13;
    if (slot === startSlot || startSlot < 0 || slot < 0) return r.partition;
    return cb.banks.find((b) => b.pages[startSlot] === r.partition)?.pages[slot] ?? r.partition;
  }

  /** The partition of `address` in a machine's current paging, read only for a banked slot. */
  partitionNow(m: Pick<MachineView, "partitionOf">, address: number): number | undefined {
    return this.isBanked(address) ? m.partitionOf?.(address) : undefined;
  }

  /** CODEBANK: the 8K page holding `address` while logical bank `bank` is in the window (undefined outside it, or for bank 0). */
  bankPartition(bank: number, address: number): number | undefined {
    const cb = this.codebank;
    if (!cb || address < cb.window || address >= cb.window + cb.windowSize) return undefined;
    return cb.banks.find((b) => b.bank === bank)?.pages[(address - cb.window) >> 13];
  }

  /** The callable a callable's code belongs to: itself, unless it is a moved part of another's body. */
  ownerOf(callable: number): number {
    return this.frames[callable]?.partOf ?? callable;
  }

  /** Whether a statement entry with this SP is in the activation of `ref`, or outside it (not in a callee). */
  atOrAbove(entry: number, sp: number, ref: Activation): boolean {
    if (sp >= ref.baseline) return true;
    // --- A moved part of the body runs below the baseline, as a call, but in the same activation
    const callable = this.statements[entry].callableIndex;
    return this.frames[callable]?.partOf === ref.callableIndex && ref.kind !== "local";
  }

  /** The live frame pointer: IX, or the word a memory frame pointer is kept in. */
  framePointer(m: MachineView): number {
    return this.framePointerAddress === undefined ? m.ix : m.readWord(this.framePointerAddress);
  }

  /** The main program's baseline SP, as the running program's prologue stored it. */
  mainBaseline(m: MachineView): number {
    return m.readWord(this.mainBaselineSymbol);
  }
}

// =================================================================================================
// The frame locator (§10.2.2)

/**
 * One activation on the stack. `baseline` is SP at each of its statement entries; `returnSlot` the
 * address of the word holding its return address (absent for the main program).
 */
export type Activation = SourceActivationInfo;

/** A return address read from the stack, with the partition of the code it returns into. */
export type StackReturn = { address: number; partition?: number };

/**
 * Reads return addresses from the stack as the code that pushed them meant them (plan §9.4). Below
 * the first cross-bank return slot, a banked address is in the bank the window holds now; a slot
 * holding the far-return entry stands for the real return address and the caller's bank, from the
 * shadow stack; above that slot, banked addresses are in the caller's bank, until the next
 * far-return slot.
 *
 * Slots pair with records from the oldest end: the outermost slot (highest address) with the first
 * record. The far-call runtime writes a record before it replaces its slot and pops it after the
 * slot has gone, so a record without a slot (paused inside `FarCall` or `FarReturn`) is always the
 * newest and leaves the pairs below it right. Built once per question: it scans the stack between
 * SP and `limit`. A stray stack word that equals the far-return entry (a local holding that
 * number) would shift the pairing; the runtime keeps nothing of its own on the Z80 stack.
 */
export function stackReader(index: SourceDebugIndex, m: MachineView, limit: number): (slot: number) => StackReturn {
  const cb = index.codebank;
  const far: { slot: number; ret: number; bank: number }[] = [];
  if (cb && m.readByte) {
    // --- The runtime's record layout (CodebankDebugInfo.records): which way the records grow, where
    // --- the bank and the return address are in one, how return slots are aligned on the stack
    const layout = cb.records;
    const pointer = m.readWord(cb.shadowStackPointer);
    const span = layout.grows === "down" ? cb.shadowStack - pointer : pointer - cb.shadowStack;
    const records = Math.max(0, Math.floor(span / layout.size));
    const slots: number[] = [];
    for (let p = m.sp; p < limit; p += layout.slotStride) if (m.readWord(p) === cb.farReturn) slots.push(p);
    // --- The outermost slot is the oldest record. Unpaired: a record without its slot (paused in the
    // --- far return) and a slot without its record (paused in a far call that replaces the slot
    // --- first); both are the newest, so pairing from the oldest end stays right
    for (let k = 0; k < Math.min(records, slots.length); k++) {
      const record = layout.grows === "down" ? cb.shadowStack - layout.size * (k + 1) : cb.shadowStack + layout.size * k;
      const bank = m.readByte(record + layout.bankOffset) & (layout.bankMask ?? 0xff);
      far.push({ slot: slots[slots.length - 1 - k], bank, ret: m.readWord(record + layout.returnOffset) });
    }
    far.sort((a, b) => a.slot - b.slot);
  }
  // --- The runtime's banked call keeps the caller's partition beside its own return address
  const banked: { slot: number; partition: number }[] = [];
  const sbc = index.stackedBankCall;
  if (sbc && m.readByte) {
    for (let p = m.sp; p < limit; p++) {
      if (m.readWord(p) === sbc.returnAddress) banked.push({ slot: p, partition: m.readByte(p + sbc.partitionOffset) });
    }
  }
  return (slot: number) => {
    let bank: number | undefined;
    for (const f of far) {
      if (f.slot === slot) return { address: f.ret, partition: index.bankPartition(f.bank, f.ret) };
      if (f.slot < slot) bank = f.bank;
      else break;
    }
    const address = m.readWord(slot);
    if (!index.isBanked(address)) return { address };
    if (banked.length) {
      // --- The innermost banked call below the slot is the one that mapped the caller's partition out
      const inner = banked.filter((b) => b.slot < slot).at(-1);
      if (inner) return { address, partition: inner.partition };
    }
    return { address, partition: bank === undefined ? m.partitionOf?.(address) : index.bankPartition(bank, address) };
  };
}

/**
 * The activation chain, innermost first and the main program last. Works from anywhere: a statement
 * entry, the middle of a statement, a prologue, the runtime. Method (§10.2.2): the innermost
 * callable from PC (or, in runtime code, from IX); a routine's return slot at IX + 2 while its frame
 * is up, otherwise the first stack word that is a call of it; the caller's IX from the saved-IX
 * word under the return address; the return addresses of local calls (BASIC's GOSUB) between an
 * activation's stack top and its baseline.
 */
export function locateActivations(index: SourceDebugIndex, m: MachineView): Activation[] {
  const out: Activation[] = [];
  const main = index.mainIndex;
  const mainBaseline = index.mainBaseline(m);
  const read = stackReader(index, m, mainBaseline);
  const siteAt = (slot: number) => {
    const r = read(slot);
    return index.returnSiteAt(r.address, r.partition);
  };
  const isRoutineSite = (site: CallSiteDebugInfo | undefined, callee?: number) =>
    !!site &&
    site.kind === "routine" &&
    site.calleeIndex !== undefined &&
    (callee === undefined || site.calleeIndex === callee);
  const inStack = (address: number) => address >= m.sp && address < mainBaseline;

  // --- The innermost callable, and its frame pointer when its frame is certainly up
  const fp = index.framePointer(m);
  let callable = index.callableAt(m.pc, index.partitionNow(m, m.pc));
  let ix: number | undefined;
  if (callable !== undefined && callable !== main) {
    const f = index.frames[callable];
    if (f && m.pc >= f.bodyStart && m.pc <= f.epilogueStart && isRoutineSite(siteAt(fp + 2), callable)) ix = fp;
  } else if (callable === undefined) {
    // --- Runtime or ROM code: the routine it was called from still has IX; else the main program
    const site = inStack(fp + 2) ? siteAt(fp + 2) : undefined;
    if (isRoutineSite(site)) {
      callable = site!.calleeIndex!;
      ix = fp;
    } else callable = main;
  }

  let low = m.sp;
  const stride = index.frameless ? 1 : 2;
  if (index.frameless && index.callableAt(m.pc, index.partitionNow(m, m.pc)) === undefined) {
    // --- Runtime code of a program without frame pointers: the first call from a user statement says who called it
    for (let p = m.sp; p < mainBaseline; p++) {
      const statement = callingStatement(index, m, read(p));
      if (statement < 0) continue;
      callable = index.statements[statement].callableIndex;
      low = p + 2;
      break;
    }
  }

  // --- Local activations of `c` in [from, to): innermost (lowest address) first
  const locals = (from: number, to: number, c: number) => {
    for (let p = from; p < to; p += 2) {
      const site = siteAt(p);
      if (site && site.kind === "local" && site.callerIndex === c) {
        out.push({ callableIndex: c, kind: "local", baseline: p, returnSlot: p, callSite: site });
      }
    }
  };

  // --- The IX value live in the activation being walked: a frameless (`fastcall`) routine builds no
  // --- frame, so its caller's IX is still in the register, or under the next frame callee's return slot
  let liveIx = fp;
  for (let guard = 0; guard < 1024; guard++) {
    if (callable === undefined || index.ownerOf(callable) === main) break;
    const f = index.frames[callable];
    const frameless = f?.convention === "fastcall";
    let slot: number | undefined;
    if (!frameless && ix !== undefined && isRoutineSite(siteAt(ix + 2), callable)) slot = ix + 2;
    else {
      for (let p = low; p < mainBaseline; p += stride) {
        if (isRoutineSite(siteAt(p), callable)) {
          slot = p;
          break;
        }
      }
    }
    if (slot === undefined || !f || (f.convention !== "frame" && !frameless)) break;
    const site = siteAt(slot)!;
    const baseline = slot - (site.returnSlotOffset ?? f.returnSlotOffset ?? (frameless ? 0 : 2));
    locals(low, baseline, callable);
    out.push({
      callableIndex: callable,
      kind: "routine",
      baseline,
      returnSlot: slot,
      callSite: site,
      ...(frameless ? {} : { ix: slot - 2 })
    });
    if (site.interruptedPcOffset !== undefined) {
      // --- An interrupt handler: under it are the activations of the code it interrupted
      const pcSlot = slot + 2 + site.interruptedPcOffset;
      const interrupted = { ...m, pc: m.readWord(pcSlot), sp: pcSlot + 2 };
      const chain = locateActivations(index, interrupted);
      out[out.length - 1].callSite = {
        ...site,
        callerIndex: chain[0].callableIndex,
        statementIndex: innermostUserStatement(index, interrupted)
      };
      return [...out, ...chain];
    }
    const caller = site.callerIndex;
    const callerFrame = index.frames[caller];
    if (!frameless) liveIx = m.readWord(slot - 2);
    ix = callerFrame?.convention === "frame" ? liveIx : undefined;
    // --- A frameless routine's first argument comes in registers; the stack holds none of it
    low = slot + 2 + (frameless ? 0 : (f.argBytes ?? 0));
    callable = caller;
  }
  locals(low, mainBaseline, main);
  out.push({ callableIndex: main, kind: "entry", baseline: mainBaseline });
  const returned = index.returnSiteAt(m.pc, index.partitionNow(m, m.pc));
  if (returned?.savedVariables) out[0].unrestored = { from: m.sp, variables: returned.savedVariables };
  return out;
}

/**
 * Follows the running statement through a debug run: the last statement entry passed, or the
 * statement a call returned into. It answers "which statement was running" where the stack cannot:
 * a runtime error raised by a `jp` from the statement itself (`ERROR n`), or from a runtime routine
 * that keeps its return address off the stack (`ArrayAddress`). Two map lookups per instruction.
 */
export class CurrentStatementTracker {
  current = -1;

  constructor(private readonly index: SourceDebugIndex) {}

  /** The addresses `observe` acts at (`SourceDebugIndex.trackedAddresses`) */
  stopAddresses(): readonly number[] {
    return this.index.trackedAddresses();
  }

  observe(pc: number, getPartition?: (address: number) => number | undefined): void {
    const partition = this.index.isBanked(pc) ? getPartition?.(pc) : undefined;
    const entry = this.index.entryAt(pc, partition);
    if (entry >= 0) {
      this.current = entry;
      return;
    }
    const site = this.index.returnSiteAt(pc, partition);
    if (site && site.statementIndex >= 0) this.current = site.statementIndex;
  }
}

/**
 * The statement whose `call` pushed this return address, or -1. The return address itself may already
 * be the next statement's, so the call is what is looked up; its opcode is checked where its code is
 * mapped in, so that data on the stack is not taken for a return address.
 */
function callingStatement(index: SourceDebugIndex, m: MachineView, r: StackReturn): number {
  const statement = index.statementAt(r.address - 1, r.partition);
  if (statement < 0) return -1;
  const mapped = r.partition === undefined || r.partition === m.partitionOf?.(r.address);
  return mapped && (m.readWord(r.address - 3) & 0xff) !== 0xcd ? -1 : statement;
}

/**
 * The user statement that is running when PC is in runtime code (a runtime error, a Z80-level step
 * into a routine): the first stack word above SP that returns into the middle of a statement — the
 * return address of the statement's call into the runtime. -1 when there is none.
 */
export function innermostUserStatement(index: SourceDebugIndex, m: MachineView): number {
  const here = index.statementAt(m.pc, index.partitionNow(m, m.pc));
  if (here >= 0) return here;
  const limit = index.mainBaseline(m);
  const read = stackReader(index, m, limit);
  const stride = index.frameless ? 1 : 2;
  for (let p = m.sp, n = 0; p < limit && n < 256; p += stride, n++) {
    const w = read(p);
    if (index.frameless) {
      const calling = callingStatement(index, m, w);
      if (calling >= 0) return calling;
      continue;
    }
    const s = index.statementAt(w.address, w.partition);
    if (s >= 0 && w.address > index.statements[s].startAddress) return s;
  }
  return -1;
}

// =================================================================================================
// The step

export type SourceStepKind =
  /** Stop at the next statement entry at any depth (§10.2.4). */
  | "into"
  /** Stop at the next statement entry of this activation or an outer one (§10.2.3). */
  | "over"
  /** Stop at the return point in the caller (§10.2.5). */
  | "out"
  /** Stop at the next statement entry on another line, or on this line's first statement again (§10.3). */
  | "overLine"
  /** Stop when the activation just inside the chosen frame has returned (§10.2.5, Run to Frame). */
  | "runToFrame"
  /** Stop at the chosen callable's first statement in a deeper activation (§10.2.4, Step Into Target). */
  | "intoTarget";

/** The registers a returned value is decoded from (G6). */
export type ReturnRegisters = SourceReturnRegisters;

export type ReturnedValue = { callableIndex: number; registers: ReturnRegisters };

/** Why a source step stopped; the IDE shows return points differently from statement entries. */
export type SourceStopKind = "statement" | "returnPoint";

export type SourceStep = {
  kind: SourceStepKind;
  index: SourceDebugIndex;
  /** The activation chain when the step began. */
  chain: Activation[];
  /** The reference activation: an index into `chain` (it moves outward as activations return). */
  level: number;
  /** runToFrame: stop once `chain[targetLevel - 1]` has returned (Step Out is 1). */
  targetLevel: number;
  /** overLine: the line the step began on, and that line's first statement. */
  startFile: number;
  startLine: number;
  lineFirstStatement: number;
  /** intoTarget: the callable to stop in. */
  targetCallable?: number;
  /** Statement entries inside interrupt handlers stop too (the setting of §10.2.7; off by default). */
  stopInInterrupts?: boolean;
  /** Interrupt handlers running when the step began: only deeper ones are outside the step. */
  baseInterruptDepth: number;
  /** FUNCTION results seen returning during the step (§10.2.6). */
  returned: ReturnedValue[];
  /**
   * The step began at a return point whose address is also the next statement's entry (a call was
   * the last thing its statement did): that statement has not run yet, so the step stops on it at
   * once instead of running it unseen.
   */
  stopAtStart?: boolean;
  /** How the step ended, once it has. */
  stoppedAt?: SourceStopKind;
  /** Where it ended: PC, and the statement to show (for a return point, the calling statement). */
  stopPc?: number;
  stopStatement?: number;
};

/**
 * Starts a source step at the machine's current state. `targetFrame` is the frame to run to (Run to
 * Frame: 1 is the caller, as Step Out); `targetCallable` the routine for Step Into Target.
 */
export function beginSourceStep(
  index: SourceDebugIndex,
  m: MachineView,
  kind: SourceStepKind,
  options: { targetFrame?: number; targetCallable?: number; previous?: SourceStep; stopInInterrupts?: boolean } = {}
): SourceStep {
  const chain = locateActivations(index, m);
  const { previous } = options;
  const partition = index.partitionNow(m, m.pc);
  const stopAtStart =
    previous?.stoppedAt === "returnPoint" &&
    previous.stopPc === m.pc &&
    index.entryAt(m.pc, partition) >= 0 &&
    (kind === "into" || kind === "over" || kind === "overLine");
  const statement = index.statementAt(m.pc, partition);
  const s = statement >= 0 ? index.statements[statement] : undefined;
  const lineFirstStatement = s
    ? (index.statements.find((x) => x.fileIndex === s.fileIndex && x.startLine === s.startLine && x.callableIndex === s.callableIndex)?.index ?? s.index)
    : -1;
  return {
    kind,
    index,
    chain,
    level: 0,
    targetLevel: kind === "out" ? 1 : kind === "runToFrame" ? Math.max(1, options.targetFrame ?? 1) : 0,
    startFile: s?.fileIndex ?? -1,
    startLine: s?.startLine ?? -1,
    lineFirstStatement,
    ...(options.targetCallable !== undefined ? { targetCallable: options.targetCallable } : {}),
    returned: [],
    baseInterruptDepth: m.interruptDepth ?? 0,
    ...(stopAtStart ? { stopAtStart } : {}),
    ...(options.stopInInterrupts ? { stopInInterrupts: true } : {})
  };
}

/** Whether a step of this kind can start here: Step Out needs something to return to. */
export function canStepOut(chain: Activation[]): boolean {
  return chain.length > 1;
}

export type SourceStepInput = {
  pc: number;
  /** Instructions executed so far in this step: a step never stops before its first one. */
  instructionsExecuted: number;
  getSp: () => number;
  getRegisters?: () => ReturnRegisters;
  /** How many interrupt handlers are running (§10.2.7). */
  getInterruptDepth?: () => number;
  /** The partition an address is in now: asked only for PC in a banked slot (CODEBANK). */
  getPartition?: (address: number) => number | undefined;
};

/**
 * Decides, after an instruction, whether a source step has arrived (§10.2.3–§10.2.5, §10.3).
 * Updates the step: its reference activation as activations return, the returned values seen, and
 * `stoppedAt` when it stops.
 */
export function shouldStopAtSourceStep(step: SourceStep, input: SourceStepInput): boolean {
  const { index } = step;
  const partition = index.isBanked(input.pc) ? input.getPartition?.(input.pc) : undefined;
  const entry = index.entryAt(input.pc, partition);
  if (input.instructionsExecuted === 0) {
    return step.stopAtStart === true && entry >= 0 ? stop(step, "statement", input.pc, entry) : false;
  }
  const site = index.returnSiteAt(input.pc, partition);
  if (entry < 0 && !site) return false;
  // --- An interrupt handler runs outside the step: its statements and returns are not the step's
  if (!step.stopInInterrupts && (input.getInterruptDepth?.() ?? 0) > step.baseInterruptDepth) return false;
  const sp = input.getSp();
  // --- A return point shows the calling statement (PC may already be the next one's entry)
  const returnPoint = () =>
    stop(step, "returnPoint", input.pc, site && site.statementIndex >= 0 ? site.statementIndex : index.statementAt(input.pc, partition));

  // --- Activations that have returned: SP is above their return slot, and PC is back in user code
  // --- (the return address of the call that made them)
  if (site) {
    let returned = false;
    while (step.level < step.chain.length - 1) {
      const a = step.chain[step.level];
      if (a.returnSlot === undefined || sp <= a.returnSlot) break;
      if (a.kind === "routine" && index.frames[a.callableIndex]?.returns && input.getRegisters) {
        step.returned.push({ callableIndex: a.callableIndex, registers: input.getRegisters() });
      }
      step.level++;
      returned = true;
    }
    if (returned) {
      // --- Back in code with no statement of its own (library code under Just My Code): not a
      // --- place to stop; Step Out goes on to the activation that code returns to
      if (site.statementIndex < 0 && index.statementAt(input.pc, partition) < 0) {
        // --- An interrupt handler returned: the next statement entry is in the code it interrupted
        if (site.interruptedPcOffset !== undefined) return false;
        if ((step.kind === "out" || step.kind === "runToFrame") && step.level >= step.targetLevel) step.targetLevel = step.level + 1;
        return false;
      }
      if ((step.kind === "out" || step.kind === "runToFrame") && step.level >= step.targetLevel) return returnPoint();
      // --- Stop where the caller's statement makes more calls, so the user can step into them
      if ((step.kind === "over" || step.kind === "into") && site.moreCallsFollow) return returnPoint();
      // --- Otherwise on: the return address may also be the next statement's entry (below)
    }
  }

  if (entry < 0) return false;
  const ref = step.chain[step.level];
  switch (step.kind) {
    case "into":
      return stop(step, "statement", input.pc, entry);
    case "over":
      // --- Entries below the baseline belong to callees (and deeper recursion): run through them
      return index.atOrAbove(entry, sp, ref) ? stop(step, "statement", input.pc, entry) : false;
    case "overLine": {
      if (!index.atOrAbove(entry, sp, ref)) return false;
      const s = index.statements[entry];
      const sameLine = s.fileIndex === step.startFile && s.startLine === step.startLine && step.level === 0;
      return !sameLine || entry === step.lineFirstStatement ? stop(step, "statement", input.pc, entry) : false;
    }
    case "intoTarget": {
      const target = step.targetCallable;
      if (target !== undefined && sp < ref.baseline && entry === index.callables[target]?.firstStatementIndex) return stop(step, "statement", input.pc, entry);
      // --- The target was never called: the statement is over
      return index.atOrAbove(entry, sp, ref) ? stop(step, "statement", input.pc, entry) : false;
    }
    case "out":
    case "runToFrame": {
      // --- An entry past the target's return (it returned without passing a call site): stop anyway
      const target = step.chain[Math.min(step.targetLevel, step.chain.length) - 1];
      return target?.returnSlot !== undefined && sp > target.returnSlot ? stop(step, "statement", input.pc, entry) : false;
    }
  }
}

function stop(step: SourceStep, kind: SourceStopKind, pc: number, statement: number): boolean {
  step.stoppedAt = kind;
  step.stopPc = pc;
  step.stopStatement = statement;
  return true;
}
