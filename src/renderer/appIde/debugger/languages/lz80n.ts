import { t as translate } from "@common/i18n/i18n";

import { formatReal, type DebugLanguageSupport, type WatchBuiltin } from "../source/language-support";
import type { WatchBinaryOp, WatchExpr, WatchValue } from "../source/watch-ast";

/**
 * The source-level debugger's LZ80N (`language: "lz80n"`). A small expression parser written for Klive from
 * LZ80N's specification: variables with fields and subscripts (`balls[i].pos.x`), numbers (`$FF`, `0xFF`,
 * `0b1010`, `1_000`, `1.5`), characters and strings, and the operators by LZ80N's precedence. `/` and `%`
 * truncate whole numbers, `~` is both XOR and NOT, `..` joins its operands as text, and comparisons give a
 * `bool`. Watches compute with JavaScript numbers, so they do not wrap at the width of `word`.
 */

type Token = { kind: "number"; value: number; real?: boolean } | { kind: "string" | "name" | "op"; value: string } | { kind: "end" };

const OPERATORS = ["..", "<<", ">>", "<=", ">=", "==", "~=", "!=", "+", "-", "*", "/", "%", "<", ">", "&", "|", "~", "(", ")", "[", "]", ",", "."];
const ESCAPES: Record<string, string> = { n: "\n", t: "\t", "\\": "\\", '"': '"', "'": "'", "0": "\0" };

class ParseError extends Error {}
const invalid = (): never => {
  throw new ParseError(translate("panels.side.watchExpr.invalidExpression"));
};

function tokenize(text: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  const take = (pattern: RegExp) => {
    const m = pattern.exec(text.slice(i));
    if (m) i += m[0].length;
    return m;
  };
  const character = (): string => {
    if (i >= text.length) invalid();
    const c = text[i++];
    return c === "\\" ? (ESCAPES[text[i++]] ?? invalid()) : c;
  };
  while (i < text.length) {
    if (take(/^\s+/)) continue;
    const based = take(/^(?:\$|0x)([0-9a-f][0-9a-f_]*)/i);
    if (based) {
      out.push({ kind: "number", value: parseInt(based[1].replaceAll("_", ""), 16) });
      continue;
    }
    const binary = take(/^0b([01][01_]*)/i);
    if (binary) {
      out.push({ kind: "number", value: parseInt(binary[1].replaceAll("_", ""), 2) });
      continue;
    }
    // --- `1..2` joins two numbers: a decimal point has a digit behind it
    const number = take(/^\d[\d_]*(\.\d+)?/);
    if (number) {
      out.push({ kind: "number", value: Number(number[0].replaceAll("_", "")), ...(number[1] ? { real: true } : {}) });
      continue;
    }
    const name = take(/^[A-Za-z_]\w*/);
    if (name) {
      out.push({ kind: "name", value: name[0] });
      continue;
    }
    if (text[i] === "'") {
      i++;
      out.push({ kind: "number", value: character().charCodeAt(0) });
      if (text[i++] !== "'") invalid();
      continue;
    }
    if (text[i] === '"') {
      i++;
      let value = "";
      while (i < text.length && text[i] !== '"') value += character();
      if (text[i++] !== '"') invalid();
      out.push({ kind: "string", value });
      continue;
    }
    const op = OPERATORS.find((o) => text.startsWith(o, i)) ?? invalid();
    out.push({ kind: "op", value: op });
    i += op.length;
  }
  out.push({ kind: "end" });
  return out;
}

/** Binary operators by LZ80N's precedence (higher binds tighter). */
const BINARY: Record<string, { prec: number; op: WatchBinaryOp | "concat"; mode?: "c" | "trunc" | "arith"; truth?: true }> = {
  or: { prec: 1, op: "or", truth: true },
  and: { prec: 2, op: "and", truth: true },
  "==": { prec: 3, op: "eq", truth: true },
  "~=": { prec: 3, op: "ne", truth: true },
  "!=": { prec: 3, op: "ne", truth: true },
  "<": { prec: 3, op: "lt", truth: true },
  "<=": { prec: 3, op: "le", truth: true },
  ">": { prec: 3, op: "gt", truth: true },
  ">=": { prec: 3, op: "ge", truth: true },
  "|": { prec: 4, op: "bor" },
  "~": { prec: 5, op: "bxor" },
  "&": { prec: 6, op: "band" },
  "<<": { prec: 7, op: "shl" },
  ">>": { prec: 7, op: "shr", mode: "arith" },
  "..": { prec: 8, op: "concat" },
  "+": { prec: 9, op: "add" },
  "-": { prec: 9, op: "sub" },
  "*": { prec: 10, op: "mul" },
  "/": { prec: 10, op: "div", mode: "c" },
  "%": { prec: 10, op: "mod", mode: "trunc" }
};
/** Words that are never a variable's name. */
const RESERVED = new Set(["and", "or", "not", "if", "then", "else", "end", "while", "do", "for", "return"]);

/** Parses an LZ80N expression into the neutral watch AST. */
export function parseLz80nExpression(text: string): WatchExpr {
  const tokens = tokenize(text);
  let pos = 0;
  const peek = () => tokens[pos];
  const isOp = (value: string) => {
    const t = peek();
    return t.kind === "op" && t.value === value;
  };
  const expect = (value: string) => (isOp(value) ? pos++ : invalid());

  const list = (): WatchExpr[] => {
    const args: WatchExpr[] = [];
    if (!isOp(")")) {
      args.push(binary(0));
      while (isOp(",")) {
        pos++;
        args.push(binary(0));
      }
    }
    expect(")");
    return args;
  };

  const named = (name: string): WatchExpr => {
    if (name === "true" || name === "false") return { kind: "number", value: name === "true" ? 1 : 0, type: "bool", typeLabel: "bool" };
    if (RESERVED.has(name)) return invalid();
    if (isOp("(")) {
      pos++;
      return { kind: "builtin", name, args: list() };
    }
    const path: Extract<WatchExpr, { kind: "part" }>["path"] = [];
    for (;;) {
      if (isOp("[")) {
        pos++;
        path.push({ subscript: binary(0) });
        expect("]");
      } else if (isOp(".")) {
        pos++;
        const field = tokens[pos++];
        if (field.kind !== "name") return invalid();
        // --- A method call would run code in the program
        if (isOp("(")) return { kind: "unsupported", message: translate("panels.side.watchExpr.unsupportedFunction", { name: field.value }) };
        path.push({ field: field.value });
      } else break;
    }
    return path.length ? { kind: "part", name, path } : { kind: "variable", name };
  };

  const unary = (): WatchExpr => {
    const t = tokens[pos++];
    if (t.kind === "number") return { kind: "number", value: t.value, ...(t.real ? { real: true } : {}) };
    if (t.kind === "string") return { kind: "string", value: t.value };
    if (t.kind === "name") return t.value === "not" ? { kind: "unary", op: "not", operand: unary(), truthType: "bool" } : named(t.value);
    if (t.kind === "end") return invalid();
    if (t.value === "(") {
      const inner = binary(0);
      expect(")");
      return inner;
    }
    if (t.value === "-") return { kind: "unary", op: "neg", operand: unary() };
    if (t.value === "~") return { kind: "unary", op: "bitnot", operand: unary() };
    return invalid();
  };

  const binary = (minPrec: number): WatchExpr => {
    let left = unary();
    for (;;) {
      const t = peek();
      const info = t.kind === "op" || t.kind === "name" ? BINARY[t.value] : undefined;
      if (!info || info.prec <= minPrec) return left;
      pos++;
      const right = binary(info.prec);
      left =
        info.op === "concat"
          ? { kind: "builtin", name: CONCAT, args: [left, right] }
          : { kind: "binary", op: info.op, left, right, ...(info.mode ? { mode: info.mode } : {}), ...(info.truth ? { truthType: "bool" } : {}) };
    }
  };

  const expression = binary(0);
  if (peek().kind !== "end") invalid();
  return expression;
}

/** `..`, which no LZ80N function name can clash with. */
const CONCAT = "..";

const numbers = (count: number, compute: (...x: number[]) => number): WatchBuiltin => (args, fail) => {
  const values = args.map((a) => (a.kind === "number" ? a.value : fail(translate("panels.side.watchExpr.numberExpected"))));
  if (values.length !== count) fail(translate("panels.side.watchExpr.invalidExpression"));
  const real = args.some((a) => a.kind === "number" && a.real);
  return { kind: "number", value: compute(...values), ...(real ? { real: true } : {}) };
};
/** A conversion to a whole number: rounds down, keeps the low bits. */
const cast = (bits: number, signed: boolean) =>
  numbers(1, (x) => {
    const low = ((Math.floor(x) % 2 ** bits) + 2 ** bits) % 2 ** bits;
    return signed && low >= 2 ** (bits - 1) ? low - 2 ** bits : low;
  });
const whole =
  (builtin: WatchBuiltin): WatchBuiltin =>
  (args, fail) => ({ kind: "number", value: builtin(args, fail).value as number });

const textOf = (v: WatchValue): string => {
  if (v.kind === "string") return v.value;
  if (v.type === "bool") return v.value !== 0 ? "true" : "false";
  // --- As `print` writes a number with a fraction: at most two decimals
  return Number.isInteger(v.value) ? String(v.value) : formatReal(Math.round(v.value * 100) / 100);
};

export const LZ80N_LANGUAGE: DebugLanguageSupport = {
  id: "lz80n",
  parseWatch(text) {
    try {
      return { expression: parseLz80nExpression(text) };
    } catch (e) {
      if (e instanceof ParseError) return { error: e.message };
      throw e;
    }
  },
  builtins: {
    [CONCAT]: (args) => ({ kind: "string", value: args.map(textOf).join("") }),
    abs: numbers(1, Math.abs),
    min: numbers(2, Math.min),
    max: numbers(2, Math.max),
    clamp: numbers(3, (x, lo, hi) => Math.min(Math.max(x, lo), hi)),
    byte: whole(cast(8, false)),
    sbyte: whole(cast(8, true)),
    word: whole(cast(16, false)),
    sword: whole(cast(16, true)),
    long: whole(cast(32, true)),
    round: whole(numbers(1, (x) => Math.floor(x + 0.5))),
    len: (args, fail) =>
      args.length === 1 && args[0].kind === "string"
        ? { kind: "number", value: args[0].value.length }
        : fail(translate("panels.side.watchExpr.needsString", { name: "len" }))
  },
  constantTypeLabel: (typeLabel) => `const ${typeLabel}`.trimEnd(),
  arrayTypeLabel: (elementLabel, dimensions) => `${elementLabel}${dimensions.map((d) => `[${d.count ?? ""}]`).join("")}`
};
