import type {
  BreakpointInfo,
  BreakpointOwner,
  BreakpointScope
} from "@abstractions/BreakpointInfo";

import { nextBankSpace } from "@common/annotations/bankSpace";

/*
 * Breakpoint ownership, kept deliberately free of dependencies.
 *
 * The main process filters a project save with `breakpointMatchesScope`, and `common/utils/breakpoints.ts`
 * — the obvious home — imports `@renderer/...` helpers, which the main process must not pull in. So
 * these three functions live on their own, importing only types.
 */

/**
 * Does this breakpoint belong to the subset `scope` is allowed to replace?
 *
 * The two facts that make this small function load-bearing:
 *
 * - **Absent owner means the project**, so `{ kind: "project" }` must match `undefined`. A
 *   truthiness or equality test against the owner object would silently exclude every breakpoint
 *   written by an older build.
 * - **Session-owned breakpoints match only `"all"`.** Nothing persists them, so no persister may
 *   clear them either; only tearing the machine down does.
 */
export function breakpointMatchesScope(
  owner: BreakpointOwner | undefined,
  scope: BreakpointScope
): boolean {
  switch (scope.kind) {
    case "all":
      return true;
    case "project":
      return owner === undefined;
    case "sidecar":
    case "nex":
      return sidecarOfOwner(owner) === scope.sidecar;
    case "annotation":
      return owner?.kind === "annotation";
    case "unitTest":
      return owner?.kind === "unitTest";
    default:
      /*
       * Loud, because the silent version cost real time.
       *
       * `BreakpointScope` is an object union, and a caller passing the bare string `"project"`
       * instead reached the end of this switch and got `undefined` — falsy. `resetBreakpointsTo`
       * reads this as `!matches` to decide what *survives*, so every breakpoint survived and the
       * replace quietly became an append. Nothing noticed, because a breakpoint's key normally
       * implies where it is armed: re-adding the same key overwrote the definition and the duplicate
       * arming was invisible. Label-anchored breakpoints separate identity from site (§13.2), which
       * is what finally exposed it — as an old breakpoint still firing at the address its label had
       * moved away from.
       *
       * Three test call sites were passing the string. Type-checking does not cover `test/`, so
       * nothing told them.
       */
      throw new Error(
        `Unknown breakpoint scope: ${JSON.stringify(scope)}. ` +
          'Scopes are objects — { kind: "project" }, not "project".'
      );
  }
}

/**
 * The owner a breakpoint installed under `scope` should carry.
 *
 * `"project"` yields `undefined` rather than an object, because that is project ownership's only
 * representation (see `BreakpointOwner`). `"all"` is not an ownership claim — it is used when
 * replacing everything, so each breakpoint keeps whatever owner it arrived with.
 */
export function ownerForScope(
  scope: BreakpointScope,
  current: BreakpointOwner | undefined
): BreakpointOwner | undefined {
  switch (scope.kind) {
    case "all":
      return current;
    case "project":
      return undefined;
    case "sidecar":
    case "nex":
      return { kind: "sidecar", sidecar: scope.sidecar };
    case "annotation":
      return { kind: "annotation" };
    case "unitTest":
      return { kind: "unitTest" };
  }
}

/**
 * The sidecar that owns a breakpoint, or `undefined` when no sidecar does. Reads the former `nex`
 * owner as the `sidecar` one (`dev/patterns/annotations.md`, "Commands").
 */
export function sidecarOfOwner(owner: BreakpointOwner | undefined): string | undefined {
  return owner?.kind === "sidecar" || owner?.kind === "nex" ? owner.sidecar : undefined;
}

/** An owner in its current form: the former `nex` kind becomes `sidecar`. */
export function normalizeBreakpointOwner(
  owner: BreakpointOwner | undefined
): BreakpointOwner | undefined {
  return owner?.kind === "nex" ? { kind: "sidecar", sidecar: owner.sidecar } : owner;
}

/**
 * Is this a logpoint read from a `LOGPOINT` source comment - owned by the build, read-only to the
 * user (`dev/plans/LOGPOINTS_PLAN.md` L10)?
 */
export function isAnnotationBreakpoint(bp: BreakpointInfo): boolean {
  return bp?.owner?.kind === "annotation";
}

/**
 * Stamp a breakpoint with the owner its installing scope implies.
 *
 * Returns a copy: the caller's object may be shared (a Redux value, a parsed project file), and
 * mutating it would make ownership depend on call order.
 */
export function withScopeOwner(bp: BreakpointInfo, scope: BreakpointScope): BreakpointInfo {
  const owner = ownerForScope(scope, bp.owner);
  const stamped: BreakpointInfo = { ...bp };
  if (owner === undefined) {
    delete stamped.owner;
  } else {
    stamped.owner = owner;
  }
  return stamped;
}

/** A bank-relative breakpoint is one bound to a bank and an offset rather than to an address. */
export function isBankRelative(bp: BreakpointInfo): boolean {
  return effectiveBankSite(bp) !== undefined;
}

/**
 * The bank and offset a breakpoint actually occupies, however it came by them.
 *
 * The bank-relative twin of `address ?? resolvedAddress`, and the single place that fallback is
 * expressed: a breakpoint may state its site directly (`bp-set 05:+$0100`) or have it filled in by
 * resolution (a label-anchored breakpoint, once its sidecar's label table has been read). Everything
 * downstream — the arming, the partition test, the key, the one-shot consumption — must treat the
 * two identically, and the way to guarantee that is for none of them to know there are two.
 *
 * A stated `address` wins, as it always has: a breakpoint is never both an address and a bank site.
 */
export function effectiveBankSite(
  bp: BreakpointInfo
): { bank: number; bankOffset: number } | undefined {
  if (bp.address !== undefined) return undefined;

  const bank = bp.bank ?? bp.resolvedBank;
  const bankOffset = bp.bankOffset ?? bp.resolvedBankOffset;
  if (bank === undefined || bankOffset === undefined) return undefined;
  return { bank, bankOffset };
}

/**
 * Is this breakpoint anchored to a label?
 *
 * True whether or not it has been resolved yet. An unresolved one is armed nowhere — like a source
 * breakpoint before its list file is read — but it still exists, is listed, and is persisted.
 */
export function isLabelAnchored(bp: BreakpointInfo): boolean {
  return !!bp.label && !!bp.labelFile;
}

/**
 * Is this breakpoint watching a Next Register write?
 *
 * The register is the binding, so this reads `nextReg` rather than a kind flag — there is no
 * `nextRegWrite` field, and `BreakpointInfo.nextReg` explains why. Written here, beside
 * `isBankRelative` and `isLabelAnchored`, because this module imports nothing but the breakpoint
 * types: the main process needs the predicate when it filters a project save, and must not pull in
 * `@renderer/...` to get it.
 */
export function isNextRegBreakpoint(bp: BreakpointInfo): boolean {
  return bp?.nextReg !== undefined;
}

/**
 * Is this breakpoint watching a ZX Spectrum Next Copper list index (`cu:`)? The index is the
 * binding, as the register is for `isNextRegBreakpoint`.
 */
export function isCopperBreakpoint(bp: BreakpointInfo): boolean {
  return bp?.copperIndex !== undefined;
}

/**
 * Is this breakpoint watching a ZX Spectrum Next sprite's attribute writes (`sp:`)? The sprite is
 * the binding, as the list index is for `isCopperBreakpoint`.
 */
export function isSpriteBreakpoint(bp: BreakpointInfo): boolean {
  return bp?.spriteIndex !== undefined;
}

/**
 * Is this a ZX Spectrum Next interrupt stop (`int:`)? The event spec is the binding, as the sprite
 * is for `isSpriteBreakpoint`.
 */
export function isInterruptStop(bp: BreakpointInfo): boolean {
  return bp?.interruptStop !== undefined;
}

/** Is this a ZX Spectrum Next DMA stop (`dma:`)? The event spec is the binding. */
export function isDmaStop(bp: BreakpointInfo): boolean {
  return bp?.dmaStop !== undefined;
}

/**
 * Is this a ZX Spectrum Next palette breakpoint (`pal:`)? The spec is the binding, as for
 * `isDmaStop` (`dev/plans/NEXT_PALETTE_DEBUGGING_PLAN.md` §3).
 */
export function isPaletteStop(bp: BreakpointInfo): boolean {
  return bp?.paletteStop !== undefined;
}

/** The attribute bytes a sprite breakpoint watches, as a 5-bit mask (all five when unset). */
export function spriteAttrMaskOf(bp: BreakpointInfo): number {
  const mask = (bp?.spriteAttrMask ?? 0x1f) & 0x1f;
  return mask === 0 ? 0x1f : mask;
}

/**
 * Is this an *event* breakpoint - one bound to something other than a Z80 address (a NextReg write,
 * a Copper instruction or a sprite attribute write)? Such a breakpoint is never an execution
 * breakpoint and has no gutter.
 */
export function isEventBreakpoint(bp: BreakpointInfo): boolean {
  return (
    isNextRegBreakpoint(bp) ||
    isCopperBreakpoint(bp) ||
    isSpriteBreakpoint(bp) ||
    isInterruptStop(bp) ||
    isDmaStop(bp) ||
    isPaletteStop(bp)
  );
}

/**
 * The 8K partition a bank-relative breakpoint must match **on the ZX Spectrum Next**.
 *
 * Kept for the Next's callers; the arithmetic lives in `nextBankSpace`, and every other machine's in
 * its own bank space (`@common/annotations/bankSpace`).
 *
 * A NEX bank is 16K and a Next partition is an 8K page, so the offset decides which half of the
 * bank — and therefore which partition — the breakpoint lives in. **This is the only place the
 * 16K-to-8K conversion happens.**
 */
export function bankRelativePartition(bank: number, bankOffset: number): number {
  return nextBankSpace.partitionOf({ bank, offset: bankOffset });
}

/**
 * Every Z80 address at which a bank-relative breakpoint could appear on the ZX Spectrum Next
 * (`nextBankSpace.candidateAddresses`).
 *
 * Its bank may be paged into any of the eight 8K slots, so the flag has to be armed at all eight
 * candidate addresses; the partition test at fire time is what picks out the one that is real. Eight
 * entries per breakpoint, against the 65,536 an I/O breakpoint already fans out to.
 */
export function bankRelativeAddresses(bankOffset: number): number[] {
  return nextBankSpace.candidateAddresses({ bank: 0, offset: bankOffset });
}

/**
 * The key prefix of a breakpoint on another CPU than the machine's own (`BreakpointInfo.cpuIndex`),
 * as `bp-set` takes it and a key shows it: the C64's drive 8, CPU 1 of its `cpus`
 * (`dev/plans/commodore/DRIVE_1541.md` D-6g5). `drive8` cannot be a partition label: `r`, `i`, `v` are
 * not hex digits, and no machine names a partition so.
 */
export const OTHER_CPU_PREFIXES: Readonly<Record<number, string>> = { 1: "drive8" };

/** The CPU index a `bp-set` prefix names (`drive8` -> 1), or `undefined` when it names none */
export function cpuIndexOfPrefix(prefix: string): number | undefined {
  const lower = prefix.toLowerCase();
  for (const [index, name] of Object.entries(OTHER_CPU_PREFIXES)) if (name === lower) return Number(index);
  return undefined;
}

/** Is this breakpoint on another CPU than the machine's own? */
export function isOtherCpuBreakpoint(bp: BreakpointInfo): boolean {
  return (bp?.cpuIndex ?? 0) !== 0;
}
