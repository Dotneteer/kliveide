import { integerSymbolsOfOutput } from "./breakpoint-condition/integer-symbols";
import {
  pushConditionSymbols,
  setBuildConditionSymbols
} from "@renderer/appIde/utils/condition-symbols";
import type { BreakpointInfo } from "@abstractions/BreakpointInfo";
import { createEmuApi } from "@common/messaging/EmuApi";
import { MessengerBase } from "@common/messaging/MessengerBase";
import { AppState } from "@common/state/AppState";
import { Store } from "@common/state/redux-light";
import { ResolvedBreakpoint } from "@emu/abstractions/ResolvedBreakpoint";
import { toHexa2, toHexa4 } from "@renderer/appIde/services/ide-commands";
import { getBreakpoints } from "@renderer/appIde/utils/breakpoint-utils";
import {
  breakpointMatchesScope,
  isCopperBreakpoint,
  isInterruptStop,
  isDmaStop,
  isNextRegBreakpoint,
  isPaletteStop,
  isSpriteBreakpoint,
  isOtherCpuBreakpoint,
  OTHER_CPU_PREFIXES
} from "./breakpoint-scope";
import { resolvedPartitionFor } from "./source-breakpoint-partition";
import { hasSourceLevelDebug, isDebuggableCompilerOutput } from "@renderer/appIde/utils/compiler-utils";
import type {
  BinarySegment,
  KliveCompilerOutput,
  SourceLevelDebugInfo,
  StatementDebugInfo
} from "@abstractions/CompilerInfo";
import { annotationBreakpoints, type AnnotationBreakpointOptions } from "./source-annotations";
import { isCommentDisabled } from "@renderer/appIde/utils/annotation-state";

/**
 * A breakpoint's key, in two forms.
 *
 * A breakpoint has no id — its identity *is* its key, derived from address, partition and type. But
 * the two things that key is used for want different strings, and conflating them is what let
 * `bp-list` print breakpoints in a notation its own sibling commands would not accept back:
 *
 *   - **Storage.** `DebugSupport` keys its `breakpointDefs` map by this, and the renderer compares
 *     breakpoints by it. It must be stable, so it names a partition by its *index* — a machine's
 *     labels can change with its configuration, and a stored key that moved with them would lose
 *     track of the breakpoint it names.
 *   - **Display.** What a user reads and types back. It names a partition by its *label*, which is
 *     what `bp-set` accepts.
 *
 * The label map is therefore a required parameter of the display form: forgetting it is now a
 * compile error rather than a silent fall back to the other notation.
 *
 * See `dev/plans/PARTITION_NAMING_UNIFICATION_PLAN.md` §8, decision 4.
 */

/**
 * A 16K bank in a key, as plain two-digit hex.
 *
 * Never through `getPartitionLabels()`: a NEX bank is 16K and a Next partition is an 8K page, so the
 * label map describes a different quantity. Routing a bank through it is how the two index spaces
 * got confused in the first place (§4.1, §4.7), and it is why the bank-relative and label-anchored
 * keys need no label map at all.
 */
function labelBankText(bank: number): string {
  return toHexa2(bank).toUpperCase();
}

/**
 * The `=$03` / `=$03/$0F` tail of a NextReg breakpoint's key: the value it filters on.
 *
 * Part of the key, so `NR:$07=$00` and `NR:$07=$03` are two breakpoints rather than one that keeps
 * overwriting itself. An absent or `$FF` mask contributes nothing, because comparing all eight bits
 * is what "no mask" means — the two spellings must not produce two keys for one breakpoint.
 *
 * A mask with no value is ignored rather than rendered. The command layer and the dialog both
 * reject that combination, so reaching here with one means something upstream is wrong; emitting
 * `/$0F` with nothing to mask would turn that into a breakpoint nobody can name back.
 */
function nextRegFilterText(bp: BreakpointInfo): string {
  if (bp.nextRegValue === undefined) return "";
  const mask = bp.nextRegMask;
  const maskPart = mask === undefined || mask === 0xff ? "" : `/$${toHexa2(mask)}`;
  return `=$${toHexa2(bp.nextRegValue)}${maskPart}`;
}

/** The `:R`/`:W`/`:IR`/`:IW` suffix that distinguishes a watchpoint from an execution breakpoint. */
function breakpointKindSuffix(bp: BreakpointInfo): string {
  if (bp.memoryRead) return ":R";
  if (bp.memoryWrite) return ":W";
  if (bp.ioRead) return ":IR";
  if (bp.ioWrite) return ":IW";
  return "";
}

/**
 * @param bp The breakpoint to name
 * @param partitionText How to render a partition index, or `undefined` when there is no partition
 */
function buildBreakpointKey(
  bp: BreakpointInfo,
  partitionText: (partition: number) => string
): string {
  /*
   * A run-to target (`dev/plans/ASSERTIONS_WATCHPOINTS_ONE_SHOT_PLAN.md` O4) lives in its own key
   * namespace. Under the plain key, `run-to $8000` replaced the user's breakpoint at `$8000` with a
   * session one-shot that was then consumed - the user's breakpoint was silently lost (B2).
   */
  if (bp.runTo) {
    return `RT:${buildBreakpointKey({ ...bp, runTo: undefined }, partitionText)}`;
  }

  /*
   * A breakpoint on another CPU (`BreakpointInfo.cpuIndex`, the C64's drive 8) names its CPU first:
   * `DRIVE8:$EBFF`, `DRIVE8:$1800:R`. The rest is the key the same breakpoint has on the machine's own
   * CPU, so `bp-set drive8:<spec>` takes back what the address spec gives.
   */
  if (isOtherCpuBreakpoint(bp)) {
    const prefix = (OTHER_CPU_PREFIXES[bp.cpuIndex!] ?? `cpu${bp.cpuIndex}`).toUpperCase();
    return `${prefix}:${buildBreakpointKey({ ...bp, cpuIndex: undefined }, partitionText)}`;
  }

  const suffix = breakpointKindSuffix(bp);
  // --- A memory range (S10) is part of the identity: `$8000+5:W`. Only on a memory kind, so the
  // --- address spec (built with the kind flags cleared) stays what `bp-*` parses; `-len` says it.
  const range =
    (bp.memoryRead || bp.memoryWrite) && bp.length !== undefined && bp.length > 1
      ? `+${bp.length}`
      : "";

  /*
   * A label-anchored breakpoint is named by its label, and named **first**.
   *
   * Its identity is the label, not wherever resolution has put it: keying it by the resolved bank
   * site would change its key every time a rebuild moved the code, which is the one thing this
   * shape exists not to do. So this branch comes before the address and bank branches, and reads
   * only the *stated* fields — never `resolvedBank`/`resolvedBankOffset`.
   *
   * File-qualified, like a source breakpoint's, because `05:DrawSprite` means different offsets in
   * different sidecars (§4.4). The bank is present for a bank's **local** label and absent for a
   * **global** one, whose value is a 16-bit address.
   */
  /*
   * A logpoint read from a `LOGPOINT` source comment (`dev/plans/LOGPOINTS_PLAN.md` §4.1): its
   * resource and line for display and click-to-source, and its address because one comment inside a
   * macro yields one logpoint per expansion. The `LP:` prefix keeps it clear of a user breakpoint on
   * the same line, so the user can still stop where a comment logs.
   */
  /*
   * `ASSERTION` and `WPMEM` comments follow the same pattern under their own prefixes (S2): `AS:`
   * for an assertion, `WP:` with the watched range and the access kind for a watchpoint. They never
   * collide with a user breakpoint at the same place, or with each other.
   */
  if (bp.owner?.kind === "annotation" && bp.resource && bp.line !== undefined) {
    const site = bp.address ?? bp.resolvedAddress;
    const at =
      site === undefined
        ? ""
        : `@${bp.partition === undefined ? "" : `${partitionText(bp.partition)}:`}$${toHexa4(site)}`;
    if (bp.annotationKind === "ASSERTION") return `AS:[${bp.resource}]:${bp.line}${at}`;
    if (bp.annotationKind === "WPMEM") {
      return `WP:[${bp.resource}]:${bp.line}${at}+${bp.length ?? 1}${suffix}`;
    }
    return `LP:[${bp.resource}]:${bp.line}${at}`;
  }

  /*
   * A watchpoint made from a Watch row (W3) is named by its build symbol, not by the address the
   * symbol resolves to: a rebuild that moves the label re-resolves it under the same key.
   */
  if (bp.watchSymbol) {
    return `WS:${bp.watchSymbol}${range}${suffix}`;
  }
  // --- (The address spec, built with the kind flags cleared, is the bare `WS:<symbol>` the
  // --- `bp-*` commands parse.)

  if (bp.label && bp.labelFile) {
    const bankPart = bp.bank === undefined ? "" : `${labelBankText(bp.bank)}:`;
    return `[${bp.labelFile}]:${bankPart}${bp.label}${suffix}`;
  }

  /*
   * A NextReg write breakpoint is named by its register, and named before the address branch.
   *
   * It carries no address at all, so the order is not strictly forced the way the label branch's
   * is — but grouping it with the other bindings that are not plain addresses is what keeps this
   * function readable, and it documents that `nextReg` is a *binding*, not a modifier on one.
   *
   * No kind suffix. The shape is the kind here: writes are the only thing a NextReg breakpoint
   * watches, so there is no `:R`/`:W` distinction to draw, exactly as with the source branch. That
   * is also what makes `getBreakpointAddressSpec` — which rebuilds the key with the kind flags
   * cleared — return this same string, so the `bp-*` commands built from it parse.
   *
   * The partition label map is unused, so the storage and display forms coincide. A register index
   * is not a partition index and must never be routed through those labels; the same trap the bank
   * branch below documents.
   */
  if (isNextRegBreakpoint(bp)) {
    return `NR:$${toHexa2(bp.nextReg)}${nextRegFilterText(bp)}`;
  }

  /*
   * A Copper breakpoint is named by its list index (`dev/plans/COPPER_DEBUGGING_PLAN.md` D3): `CU:$00B`.
   * Like `NR:`, it has no kind suffix and no partition, and cannot collide with a partition label
   * (`parseNextPartitionLabel` takes `R0`-`R3`, `X0`/`X1`, `DM`, `M0`-`MF`, `UN` and hex digits;
   * `CU` is none of them).
   */
  if (isCopperBreakpoint(bp)) {
    return `CU:$${(bp.copperIndex! & 0x3ff).toString(16).toUpperCase().padStart(3, "0")}`;
  }

  /*
   * A sprite-attribute breakpoint is named by its sprite: `SP:$0C`. The attribute filter is not
   * part of it (`BreakpointInfo.spriteAttrMask`). `SP` cannot collide with a partition label either
   * (`S` and `P` are not hex digits).
   */
  if (isSpriteBreakpoint(bp)) {
    return `SP:$${toHexa2(bp.spriteIndex! & 0x7f)}`;
  }

  /*
   * An interrupt stop is named by its event spec (NEXT_INTERRUPTS_DEBUGGING_PLAN §5): `INT:ACK:ULA`,
   * `INT:WAIT:300`. `INT` cannot collide with a partition label (`I`, `N`, `T` are not hex digits).
   */
  if (isInterruptStop(bp)) {
    return `INT:${bp.interruptStop!.toUpperCase()}`;
  }

  // --- A DMA stop is named by its event spec (NEXT_DMA_DEBUGGING_PLAN §12): `DMA:END`, `DMA:COUNT:256`.
  // --- `M` is not a hex digit, so `DMA` cannot be a partition label.
  if (isDmaStop(bp)) {
    return `DMA:${bp.dmaStop!.toUpperCase()}`;
  }

  // --- A palette breakpoint is named by its spec (NEXT_PALETTE_DEBUGGING_PLAN §3): `PAL:SPR1:$03`,
  // --- `PAL:TM:LIVE`. `P` is not a hex digit, so `PAL` cannot be a partition label.
  if (isPaletteStop(bp)) {
    return `PAL:${bp.paletteStop!.toUpperCase()}`;
  }

  if (bp.address !== undefined) {
    // --- Breakpoint defined with address
    if (bp.partition === undefined) {
      return `$${toHexa4(bp.address)}${range}${suffix}`;
    }
    return `${partitionText(bp.partition)}:$${toHexa4(bp.address)}${range}${suffix}`;
  } else if (bp.bank !== undefined && bp.bankOffset !== undefined) {
    // --- Stated fields only, for the same reason the label branch above uses them: a resolved site
    // --- must not become part of the key.
    // --- Bank-relative: an offset inside a ZX Spectrum Next 16K bank, wherever that bank is paged.
    //
    // --- The `+` is what separates this from the absolute `<partition>:<address>` form, and it is
    // --- safe because no address literal can begin with one (`$`, a digit, or `%`).
    //
    // --- The bank is rendered as a plain 2-digit hex number rather than through the partition label
    // --- map, because it is a **16K bank**, not a partition index — the map describes 8K pages.
    // --- Routing it through the labels is how the two index spaces got confused before.
    return `${labelBankText(bp.bank)}:+$${toHexa4(bp.bankOffset)}${range}${suffix}`;
  } else if (bp.resource && bp.line !== undefined) {
    // --- A statement breakpoint adds its column; line breakpoints keep the key they always had
    return `[${bp.resource}]:${bp.line}${bp.column !== undefined ? `:${bp.column}` : ""}`;
  }
  throw new Error("Breakpoint info does not have key information.");
}

/**
 * The breakpoint's stable identity, for map keys and comparisons. **Never shown to a user** — it
 * names a partition by index (`-1:$8000`), which is not a notation any command accepts.
 */
export function getBreakpointStorageKey(bp: BreakpointInfo): string {
  return buildBreakpointKey(bp, (partition) => partition.toString(16));
}

/**
 * The breakpoint as a user reads and types it (`R0:$8000`).
 *
 * @param partitionLabels The machine's `getPartitionLabels()` map. Required: a display key built
 *   without it would silently come out in the storage notation, which is the bug this split exists
 *   to prevent.
 */
export function getBreakpointDisplayKey(
  bp: BreakpointInfo,
  partitionLabels: Record<number, string>
): string {
  return buildBreakpointKey(bp, (partition) => partitionLabels?.[partition] ?? "?");
}

/**
 * The `<address-spec>` part of a breakpoint's display key — the half a `bp-*` command accepts.
 *
 * A third form, and the reason it has to exist: the display key ends in `:R`/`:W`/`:IR`/`:IW` for a
 * watchpoint, while the commands take the kind as an *option* (`-r`, `-w`, `-i`, `-o`) and would
 * not parse that suffix as part of an address. Anything that builds a command from a breakpoint
 * therefore needs the spec, not the key.
 *
 * The disassembly gutter is the case that found this. It passes the display key for the shapes that
 * have no plain address — source-bound and bank-relative — and `BreakpointIndicator` builds
 * `bp-set` / `bp-del` / `bp-en` from whatever it is handed, so a memory-write breakpoint on a NEX
 * bank produced `bp-del 05:+$0100:W -w`: unparseable, nothing removed, and a dot the user could not
 * click away.
 *
 * @param bp The breakpoint to name
 * @param partitionLabels The machine's `getPartitionLabels()` map, as for the display key
 */
export function getBreakpointAddressSpec(
  bp: BreakpointInfo,
  partitionLabels: Record<number, string>
): string {
  // --- Built from a copy with the kind flags cleared, rather than by trimming the suffix off the
  // --- finished key: a `:W` is also just two characters, and a future address notation that ended
  // --- in one would make string surgery silently wrong.
  return buildBreakpointKey(
    {
      ...bp,
      memoryRead: undefined,
      memoryWrite: undefined,
      ioRead: undefined,
      ioWrite: undefined,
      // --- A command names the place; the `RT:` namespace is storage-only (O4)
      runTo: undefined
    },
    (partition) => partitionLabels?.[partition] ?? "?"
  );
}

/*
 * The ownership/scope helpers live in `breakpoint-scope.ts`, which imports nothing but the
 * `BreakpointInfo` types. This module cannot host them: it reaches into `@renderer/...` for
 * `toHexa4` and `getBreakpoints`, and the main process needs the scope helpers when it filters a
 * project save. Re-exported here so renderer callers can keep importing from one place.
 */
export {
  breakpointMatchesScope,
  ownerForScope,
  withScopeOwner
} from "./breakpoint-scope";

/**
 * The statement a statement breakpoint at (`line`, `column`) stands for: the one on the line whose
 * range holds the column, else the first one starting after it (plan §10.3).
 */
export function statementAtColumn(
  info: SourceLevelDebugInfo,
  fileIndex: number,
  line: number,
  column: number
): StatementDebugInfo | undefined {
  const onLine = info.statements
    .filter((s) => s.fileIndex === fileIndex && s.startLine === line && s.endAddress > s.startAddress)
    .sort((a, b) => a.startColumn - b.startColumn);
  return (
    onLine.find((s) => column >= s.startColumn && (s.endLine > line || column < s.endColumn)) ??
    onLine.find((s) => s.startColumn >= column)
  );
}

// --- Sends all resolved source code breakpoints to the emulator
export async function refreshSourceCodeBreakpoints(
  store: Store<AppState>,
  messenger: MessengerBase
): Promise<void> {
  const compilation = store.getState().compilation!;
  // --- The partition convention differs by machine: an 8K page on the Next, a 16K bank elsewhere.
  const machineId = store.getState().emulatorState?.machineId;
  const emuApi = createEmuApi(messenger);
  const resolvedBp: ResolvedBreakpoint[] = [];
  // --- Warnings are listed with the errors but do not fail the compilation
  if (compilation.result && !compilation.failed && !compilation.result.errors?.some((e) => !e.isWarning)) {
    // --- Breakpoint conditions bind to the last *successful* build's integer symbols
    // --- (`dev/plans/CONDITIONAL_BREAKPOINTS_PLAN.md` §3.6). This runs after every build path, so it
    // --- is the one place that keeps the emulator's table current.
    setBuildConditionSymbols(
      integerSymbolsOfOutput(compilation.result)
    );
    await pushConditionSymbols(emuApi);

    // --- The build's `LOGPOINT`, `ASSERTION` and `WPMEM` comments replace the previous build's
    // --- (`dev/plans/LOGPOINTS_PLAN.md` L10) in **one** install - two would each delete the other's
    // --- (`dev/plans/ASSERTIONS_WATCHPOINTS_ONE_SHOT_PLAN.md` §4.4). A build without any clears them; a
    // --- failed build never gets here, so it keeps them.
    await emuApi.resetBreakpointsTo(
      buildLogpoints(compilation.result, store.getState().project?.folderPath, machineId, {
        switches: store.getState().sourceComments,
        isDisabled: isCommentDisabled
      }),
      { kind: "annotation" }
    );

    if (!isDebuggableCompilerOutput(compilation.result)) {
      return;
    }

    // --- There can be source code breakpoints. Only the project's own: this call replaces the
    // --- project scope, so a sidecar's breakpoints or the build's `LOGPOINT` logpoints handed in
    // --- here would be restamped as project-owned (`dev/plans/LOGPOINTS_PLAN.md` L10).
    const all = await getBreakpoints(messenger);
    const bps = all.filter((bp) => breakpointMatchesScope(bp.owner, { kind: "project" }));
    // --- Session-owned source breakpoints (a user's one-shot, a run-to target) are resolved too,
    // --- but never reinstalled under the project scope (`dev/plans/ASSERTIONS_WATCHPOINTS_ONE_SHOT_PLAN.md` O2)
    const toResolve = [
      ...bps,
      ...all.filter((bp) => bp.owner?.kind === "session" && bp.resource && bp.exec)
    ];
    const sourceLevel = hasSourceLevelDebug(compilation.result) ? compilation.result.sourceLevelDebug : undefined;
    for (const bp of toResolve) {
      if (!bp.resource) continue;
      delete bp.resolvedAddress;
      const fileIndex = compilation.result.sourceFileList.findIndex((fi) =>
        fi.filename.endsWith(bp.resource!)
      );
      // --- A statement breakpoint (plan §10.3): the statement whose range on its line holds the column
      if (fileIndex >= 0 && bp.column !== undefined) {
        const statement = sourceLevel ? statementAtColumn(sourceLevel, fileIndex, bp.line!, bp.column) : undefined;
        if (statement) {
          // --- A banked statement (CODEBANK) shares its address with the other banks: its page decides
          resolvedBp.push({
            resource: bp.resource,
            line: bp.line!,
            column: bp.column,
            address: statement.startAddress,
            ...(statement.partition !== undefined ? { partition: statement.partition } : {})
          });
        }
        continue;
      }
      if (fileIndex >= 0) {
        const lineInfo = compilation.result.listFileItems.find(
          (li) => li.fileIndex === fileIndex && li.lineNumber === bp.line // && !li.isMacroInvocation
        );
        if (lineInfo) {
          /*
           * The segment the line was assembled into, which is what says whether it is banked.
           *
           * `segmentIndex` has always been on the list-file item and `bank`/`bankOffset` have
           * always been on the segment; nothing joined them, so the partition was thrown away and
           * the breakpoint fired in whichever `.bank` section happened to be paged.
           */
          const segment =
            lineInfo.segmentIndex === undefined
              ? undefined
              : compilation.result.segments?.[lineInfo.segmentIndex];
          resolvedBp.push({
            resource: bp.resource,
            line: bp.line!,
            address: lineInfo.address,
            partition: resolvedPartitionFor(segment, lineInfo.address, machineId)
          });
        }
      }
    }
    // --- Read-modify-write of the whole set, so owners survive; scoped for intent, and so that a
    // --- source-breakpoint refresh cannot clear a sidecar's or a session's breakpoints.
    await emuApi.resetBreakpointsTo(bps, { kind: "project" });
  }

  await emuApi.resolveBreakpoints(resolvedBp);
}

/**
 * Install the last successful build's comment breakpoints again - after a switch changed (S6) - with
 * no rebuild. A failed or missing build installs nothing new.
 */
export async function reinstallAnnotationBreakpoints(
  store: Store<AppState>,
  messenger: MessengerBase
): Promise<void> {
  const compilation = store.getState().compilation;
  if (!compilation?.result || compilation.failed || compilation.result.errors?.some((e) => !e.isWarning)) {
    return;
  }
  await createEmuApi(messenger).resetBreakpointsTo(
    buildLogpoints(
      compilation.result,
      store.getState().project?.folderPath,
      store.getState().emulatorState?.machineId,
      { switches: store.getState().sourceComments, isDisabled: isCommentDisabled }
    ),
    { kind: "annotation" }
  );
}

/**
 * The breakpoints of a build's DeZog comments - `LOGPOINT`, `ASSERTION` and `WPMEM` - keyed to
 * project-relative resources like source breakpoints, each in the partition its segment's bank
 * implies. `options` carries the per-project switches and the session's disabled comments.
 */
export function buildLogpoints(
  output: KliveCompilerOutput | undefined,
  projectFolder: string | undefined,
  machineId: string | undefined,
  options: AnnotationBreakpointOptions = {}
): BreakpointInfo[] {
  const folder = projectFolder?.replace(/\\/g, "/").replace(/\/$/, "");
  return annotationBreakpoints(
    output,
    (filename) => {
      const normalised = filename.replace(/\\/g, "/");
      return folder && normalised.startsWith(`${folder}/`)
        ? normalised.substring(folder.length + 1)
        : normalised;
    },
    (annotation) => {
      const segment =
        annotation.segmentIndex === undefined
          ? undefined
          : (output as { segments?: BinarySegment[] })?.segments?.[annotation.segmentIndex];
      return segment ? resolvedPartitionFor(segment, annotation.address, machineId) : undefined;
    },
    options
  );
}
