import type { SourceLevelDebugInfo, StatementDebugInfo } from "@abstractions/CompilerInfo";
import type {
  SourceActivationInfo,
  SourceStopInfo,
  StructDebugInfo,
  SourceValueType,
  VariableDebugInfo
} from "@abstractions/SourceDebugInfo";

import { arrayTypeLabel, constantTypeLabel, elementName, formatRaw, NEUTRAL_LANGUAGE, type DebugLanguageSupport } from "./language-support";
import { decodeRegisters, decodeValue, valueSize, type DecodedValue, memoryFor, type MemoryView } from "./value-decoder";

/**
 * The Variables panel's model (plan §10.7): which variables the selected frame sees, where each one
 * lives, and its value — decoded from a snapshot of the machine's memory, so it can be tested
 * without an emulator or a DOM.
 */

/** One row of the Variables tree. `expand` lists its children (an array's dimensions or elements). */
export type VariableNode = {
  /** Unique within its section: the tree keys expansion on it. */
  id: string;
  name: string;
  type: string;
  value: string;
  /** Where the value is (for the tooltip and a data breakpoint); absent for constants and results. */
  address?: number;
  decoded?: DecodedValue;
  /** A scalar in memory: its type, so the panel can write a new value (§10.7). */
  valueType?: SourceValueType;
  expand?: () => VariableNode[];
  /** CODEBANK: the node is bank-local data of this logical bank (`address` is in the window, in the bank's pages). */
  bank?: number;
};

/** Marks a node and everything it expands to as bank-local. */
function inBankNode(node: VariableNode, bank: number): VariableNode {
  const expand = node.expand;
  return { ...node, bank, ...(expand ? { expand: () => expand().map((n) => inBankNode(n, bank)) } : {}) };
}

export type VariableSections = {
  /** FUNCTION results that returned during the last step (§10.2.6). */
  returned: VariableNode[];
  /** The selected frame's parameters and locals; undefined for the main program. */
  locals?: VariableNode[];
  /** Why the locals are empty: the routine's frame is not set up yet (the view words it) */
  localsFrameNotSetUp?: boolean;
  globals: VariableNode[];
};

/** Elements shown per page when an array dimension is long. */
export const ARRAY_PAGE = 100;

/** An array's layout: read from its runtime descriptor (runtime ABI §2.3), or declared for inline storage. */
export type ArrayLayout = {
  data: number;
  elementType: SourceValueType;
  elementLabel: string;
  elementSize: number;
  /** Per dimension; `count` is undefined when it cannot be known (an array parameter's first). */
  dimensions: { lower: number; count?: number }[];
  /** The data is outside the 64K: its addresses count from its first partition and do not wrap. */
  beyond64K?: boolean;
};

/** What reading a node's children needs besides memory. */
type NodeContext = { mem: MemoryView; lang: DebugLanguageSupport; structs?: readonly StructDebugInfo[]; beyond64K?: boolean };

/** The address of a variable's value (or of its array descriptor), or undefined when it cannot be read. */
export function variableAddress(v: VariableDebugInfo, mem: MemoryView, ix: number | undefined): number | undefined {
  let address: number;
  if (v.location.at === "absolute") address = v.location.address;
  // --- Read through the pages' own view (`memoryFor`), which starts at 0
  else if (v.location.at === "pages") address = 0;
  else if (v.location.at === "frame") {
    if (ix === undefined) return undefined;
    address = (ix + v.location.ixOffset) & 0xffff;
  } else return undefined;
  return v.byRef ? mem.word(address) : address;
}

/** `address` is the variable's storage: its descriptor (`layout: "descriptor"`), or its first element (`inline`). */
export function arrayLayout(v: VariableDebugInfo, mem: MemoryView, address: number, lang: DebugLanguageSupport = NEUTRAL_LANGUAGE): ArrayLayout {
  const elementType = v.array!.elementType;
  const elementLabel = v.array!.elementLabel ?? elementType;
  const declared = v.array!.dimensions;
  const fromDeclared = (data: number): ArrayLayout => ({
    data,
    elementType,
    elementLabel,
    elementSize: valueSize(elementType, lang),
    dimensions: (declared ?? []).map((d) => ({ lower: d.lower, count: d.upper - d.lower + 1 })),
    ...(v.location.at === "pages" ? { beyond64K: true } : {})
  });
  if (v.array!.layout === "inline") return fromDeclared(address);
  const descriptor = address;
  const dimTable = mem.word(descriptor);
  const data = mem.word(descriptor + 2);
  if (declared?.length) return fromDeclared(data);
  // --- An array parameter: the argument's own descriptor says how many dimensions and how long all
  // --- but the first are; the bound tables, when the program keeps them, give the rest
  const n = mem.word(dimTable) + 1;
  const lbTable = mem.word(descriptor + 4);
  const ubTable = mem.word(descriptor + 6);
  const dimensions: ArrayLayout["dimensions"] = [];
  for (let i = 0; i < n; i++) {
    const lower = lbTable ? mem.word(lbTable + 2 * i) : 0;
    let count: number | undefined = i > 0 ? mem.word(dimTable + 2 * i) : undefined;
    if (ubTable) count = mem.word(ubTable + 2 * i) - lower + 1;
    dimensions.push({ lower, ...(count !== undefined ? { count } : {}) });
  }
  return { data, elementType, elementLabel, elementSize: mem.byte(dimTable + 2 * n) || valueSize(elementType, lang), dimensions };
}

/** The address of an element; subscripts are the source's (lower bound included). */
export function elementAddress(layout: ArrayLayout, subscripts: number[]): number | undefined {
  let flat = 0;
  for (let i = 0; i < layout.dimensions.length; i++) {
    const d = layout.dimensions[i];
    const index = subscripts[i] - d.lower;
    if (index < 0 || (d.count !== undefined && index >= d.count)) return undefined;
    if (i > 0 && d.count === undefined) return undefined;
    flat = flat * (i > 0 ? d.count! : 1) + index;
  }
  const address = layout.data + flat * layout.elementSize;
  return layout.beyond64K ? address : address & 0xffff;
}

/** The fields of a `struct.<size>:<name>` representation; undefined for any other. */
export function structOf(type: SourceValueType, structs: readonly StructDebugInfo[] | undefined): StructDebugInfo | undefined {
  const name = /^struct\.\d+:(.*)$/.exec(type)?.[1];
  return name === undefined ? undefined : structs?.find((s) => s.name === name);
}

/** The layout of an array stored in place, its subscripts counting from 0 (a struct's array field). */
function inlineLayout(data: number, elementType: SourceValueType, elementLabel: string, counts: number[], lang: DebugLanguageSupport, beyond64K?: boolean): ArrayLayout {
  return {
    data,
    elementType,
    elementLabel,
    elementSize: valueSize(elementType, lang),
    dimensions: counts.map((count) => ({ lower: 0, count })),
    ...(beyond64K ? { beyond64K } : {})
  };
}

/** A value that is not an array: a scalar, or a struct that expands to its fields. */
function valueNode(id: string, name: string, type: SourceValueType, label: string, address: number, ctx: NodeContext): VariableNode {
  const { mem, lang } = ctx;
  const struct = structOf(type, ctx.structs);
  if (struct) {
    return {
      id,
      name,
      type: label,
      value: "",
      address,
      expand: () =>
        struct.fields.map((f) => {
          const fieldId = `${id}.${f.name}`;
          const at = address + f.offset;
          if (!f.dimensions) return valueNode(fieldId, f.name, f.type, f.typeLabel, at, ctx);
          return arrayNode(fieldId, f.name, inlineLayout(at, f.type, f.typeLabel, f.dimensions, lang, ctx.beyond64K), at, ctx);
        })
    };
  }
  const decoded = decodeValue(type, mem, address, lang);
  return { id, name, type: label, value: decoded.text, address, decoded, valueType: type };
}

/** The children of an array node at `prefix` (the subscripts chosen so far), paged by ARRAY_PAGE. */
function arrayChildren(
  id: string,
  name: string,
  layout: ArrayLayout,
  ctx: NodeContext,
  prefix: number[],
  from?: number,
  to?: number
): VariableNode[] {
  const d = layout.dimensions[prefix.length];
  if (d.count === undefined) return [];
  const first = from ?? d.lower;
  const last = to ?? d.lower + d.count - 1;
  if (last - first + 1 > ARRAY_PAGE) {
    const pages: VariableNode[] = [];
    for (let lo = first; lo <= last; lo += ARRAY_PAGE) {
      const hi = Math.min(lo + ARRAY_PAGE - 1, last);
      pages.push({
        id: `${id}[${lo}]`,
        name: `[${lo} … ${hi}]`,
        type: "",
        value: "",
        expand: () => arrayChildren(id, name, layout, ctx, prefix, lo, hi)
      });
    }
    return pages;
  }
  const out: VariableNode[] = [];
  const leaf = prefix.length === layout.dimensions.length - 1;
  for (let i = first; i <= last; i++) {
    const subscripts = [...prefix, i];
    const label = elementName(ctx.lang, name, subscripts, !leaf);
    const childId = `${id}(${subscripts.join(",")})`;
    if (leaf) {
      out.push(valueNode(childId, label, layout.elementType, layout.elementLabel, elementAddress(layout, subscripts)!, ctx));
    } else {
      out.push({
        id: childId,
        name: label,
        type: "",
        value: "",
        expand: () => arrayChildren(childId, name, layout, ctx, subscripts)
      });
    }
  }
  return out;
}

/** An array's row: its type with the bounds, its address, and its elements. */
function arrayNode(id: string, name: string, layout: ArrayLayout, address: number, ctx: NodeContext): VariableNode {
  const allocated = layout.data !== 0 || !!layout.beyond64K;
  return {
    id,
    name,
    type: arrayTypeLabel(ctx.lang, layout.elementLabel, layout.dimensions),
    value: layout.beyond64K ? "" : allocated ? `$${layout.data.toString(16).toUpperCase().padStart(4, "0")}` : "not allocated",
    address,
    ...(allocated && layout.dimensions[0].count !== undefined ? { expand: () => arrayChildren(id, name, layout, ctx, []) } : {})
  };
}

/** Takes the addresses off a node outside the 64K, and off everything in it: there is no CPU address to show or write. */
function withoutAddress(node: VariableNode): VariableNode {
  const { address: _address, expand, ...rest } = node;
  return { ...rest, ...(expand ? { expand: () => expand().map(withoutAddress) } : {}) };
}

/** The row for one variable, or undefined when its storage cannot be read now. */
export function variableNode(
  v: VariableDebugInfo,
  mem: MemoryView,
  ix: number | undefined,
  lang: DebugLanguageSupport = NEUTRAL_LANGUAGE,
  structs?: readonly StructDebugInfo[]
): VariableNode | undefined {
  const id = `${v.scope === "global" ? "g" : `l${v.scope.callableIndex}`}:${v.name}`;
  if (v.location.at === "constant") {
    const value = v.location.value;
    return {
      id,
      name: v.displayName,
      type: constantTypeLabel(lang, v.typeLabel),
      value:
        typeof value === "string"
          ? formatRaw(lang, { kind: "text", codes: [...value].map((c) => c.charCodeAt(0)), truncated: false })
          : v.type === "bool"
            ? formatRaw(lang, { kind: "bool", value: value !== 0 })
            : String(value)
    };
  }
  // --- Bank-local data (CODEBANK) is read from its bank's pages; it is not editable through the 64K view
  if (v.bank) {
    const node = variableNode({ ...v, bank: undefined }, memoryFor(mem, v), ix, lang, structs);
    return node && inBankNode(node, v.bank);
  }
  const address = variableAddress(v, mem, ix);
  if (address === undefined) return undefined;
  const beyond64K = v.location.at === "pages";
  const ctx: NodeContext = { mem: beyond64K ? memoryFor(mem, v) : mem, lang, structs, ...(beyond64K ? { beyond64K } : {}) };
  const node = v.array
    ? arrayNode(id, v.displayName, arrayLayout(v, mem, address, lang), address, ctx)
    : valueNode(id, v.displayName, v.type, v.typeLabel, address, ctx);
  return beyond64K ? withoutAddress(node) : node;
}

/** The statement a frame stands at: the running one, or the one that made the call. */
export function frameStatement(
  info: SourceLevelDebugInfo,
  chain: SourceActivationInfo[],
  frame: number,
  stop: SourceStopInfo | undefined
): StatementDebugInfo | undefined {
  const index = frame === 0 ? (stop && stop.statementIndex < 0 ? stop.userStatementIndex : stop?.statementIndex) : chain[frame - 1]?.callSite?.statementIndex;
  return index === undefined || index < 0 ? undefined : info.statements[index];
}

/**
 * The variables in scope `scope` as a frame sees them. Of several with one name (declared in different
 * blocks), the last one declared at or before the frame's statement; and a variable at a fixed address
 * that the frame's routine saved around the call it is waiting for, or that has just returned, is read from the stack.
 */
export function frameVariables(
  variables: readonly VariableDebugInfo[],
  chain: SourceActivationInfo[],
  frame: number,
  at?: { fileIndex: number; startLine: number }
): VariableDebugInfo[] {
  const chosen = new Map<string, VariableDebugInfo>();
  for (const v of variables) {
    const known = chosen.get(v.displayName);
    const declaredBefore = !!at && v.declaredAt.fileIndex === at.fileIndex && v.declaredAt.line <= at.startLine;
    if (!known || (declaredBefore && (known.declaredAt.line <= v.declaredAt.line || known.declaredAt.line > at!.startLine))) {
      chosen.set(v.displayName, v);
    }
  }
  const call = chain[frame - 1];
  const unrestored = frame === 0 ? chain[0]?.unrestored : undefined;
  const saved = unrestored?.variables ?? call?.callSite?.savedVariables;
  const from = unrestored?.from ?? (call?.returnSlot === undefined ? undefined : call.returnSlot + 2);
  if (!saved || from === undefined) return [...chosen.values()];
  return [...chosen.values()].map((v) => {
    const slot = v.location.at === "absolute" ? saved.find((s) => s.address === (v.location as { address: number }).address) : undefined;
    return slot ? { ...v, location: { at: "absolute", address: (from + slot.offset) & 0xffff } } : v;
  });
}

/** The IX of the activation whose locals `frame` shows: a local activation runs in its enclosing routine's frame. */
export function frameIx(chain: SourceActivationInfo[], frame: number): number | undefined {
  const a = chain[frame];
  if (!a) return undefined;
  if (a.kind !== "local") return a.ix;
  for (let k = frame + 1; k < chain.length; k++) {
    if (chain[k].callableIndex === a.callableIndex && chain[k].kind === "routine") return chain[k].ix;
  }
  return undefined;
}

export function buildVariableSections(
  info: SourceLevelDebugInfo,
  chain: SourceActivationInfo[],
  frame: number,
  stop: SourceStopInfo | undefined,
  mem: MemoryView,
  lang: DebugLanguageSupport = NEUTRAL_LANGUAGE
): VariableSections {
  const ext = info.extensions;
  const variables = ext?.variables ?? [];
  const returned = (stop?.returned ?? []).flatMap((r, i) => {
    const callable = info.callables[r.callableIndex];
    const returns = ext?.frames[r.callableIndex]?.returns;
    if (!returns) return [];
    const decoded = decodeRegisters(returns, r.registers, mem, lang);
    return [{ id: `r${i}`, name: `${callable?.name ?? "?"}()`, type: returns.typeLabel, value: decoded.text, decoded }];
  });
  const globals = variables
    .filter((v) => v.scope === "global")
    .map((v) => variableNode(v, mem, undefined, lang, ext?.structs))
    .filter((n): n is VariableNode => !!n);

  const activation = chain[frame];
  if (!activation) return { returned, globals };
  const callableIndex = activation.callableIndex;
  const scoped = variables.filter((v) => v.scope !== "global" && v.scope.callableIndex === callableIndex);
  const isRoutine = ext?.frames[callableIndex]?.convention === "frame";
  if (!isRoutine) {
    // --- A routine without a frame, or the main program, may keep its own variables at fixed addresses
    if (!scoped.some((v) => v.location.at === "absolute")) return { returned, globals };
    const locals = frameVariables(scoped, chain, frame, frameStatement(info, chain, frame, stop))
      .map((v) => variableNode(v, mem, undefined, lang, ext?.structs))
      .filter((n): n is VariableNode => !!n);
    return { returned, globals, locals };
  }
  const ix = frameIx(chain, frame);
  if (ix === undefined) {
    return { returned, globals, locals: [], localsFrameNotSetUp: true };
  }
  const locals = scoped.map((v) => variableNode(v, mem, ix, lang)).filter((n): n is VariableNode => !!n);
  return { returned, globals, locals };
}
