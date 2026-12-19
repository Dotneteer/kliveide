import {
  BasicTokenizeError,
  tokenizeUnits,
  type TokenUnit
} from "@common/basic/spectrumBasicTokenizer";

/*
 * The Sinclair BASIC listing reader (dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md, D3, D4.1, §5): the
 * text of a `.sbas` file to the lines of a program, with every mistake as a diagnostic that points
 * at its source columns.
 *
 * The format is zmakebas's (its interface only; Klive's own code), plus a little:
 * - one text line per BASIC line; a `\` as a line's last character joins the next line (its leading
 *   spaces dropped);
 *   blank lines and lines starting with `#` are skipped; `#!` lines are Klive's directives, which
 *   zmakebas skips as comments: `#!name "GAME"`, `#!autostart 10|@label|none`,
 *   `#!labels [start=10] [step=2]`, `#!model 48|128`, `#!strict`;
 * - numbered lines, or with `#!labels` lines without numbers (10, 12, 14... by default). There
 *   `@name:` at a line's start labels that line (or, alone, the next one), `@name` anywhere (in
 *   strings too) is the line's number: the longest defined label matching there, case-sensitive.
 *   `9000+5` numbers a line 9000 and steps the next ones by 5;
 * - escapes: `\a`..`\u` UDGs (`\t`, `\u` only with `#!model 48`), `\*` (c), `\` and a 2x2 drawing of
 *   ` `, `.`, `'`, `:` for the block graphics, `\@`, `\\`, `\{n}` / `\{0xnn}` any byte, and a
 *   backquote for the pound sign. The Unicode pound, copyright and block characters are read too;
 * - a number literal followed by `\{14}` and five bytes keeps that hidden form (the listing writer
 *   writes it for a number whose hidden value differs from its digits).
 *
 * Out-of-order and repeated line numbers are warnings (errors with `#!strict`): the program is
 * sorted, and a later line replaces an earlier one with its number, as typing them would.
 *
 * The listing also comes back as blocks, each BASIC line with its continuation lines and the
 * comment lines right above it: what the future sorting editor moves (plan §8).
 */

/** The BASIC dialect a listing is written in: whether SPECTRUM and PLAY are keywords */
export type SinclairBasicModel = 48 | 128;

/** A place in the source: 0-based line and column */
export type SourcePosition = { line: number; column: number };

/**
 * A mistake in a listing. `code` names its message (`compiler.sinclair.<code>`, `sinclairMessage`),
 * `args` fills it in. Lines and columns are 0-based; `endColumn` is exclusive.
 */
export type SinclairDiagnostic = {
  code: string;
  args?: Record<string, string>;
  line: number;
  startColumn: number;
  endColumn: number;
  isWarning: boolean;
};

/** A BASIC line of the program */
export type ListingLine = {
  number: number;
  /** The body as typed: tokens, no hidden numbers or DEF FN slots, ENTER last (what the ROM checks) */
  typed: number[];
  /** Where each byte of `typed` came from */
  typedOrigins: SourcePosition[];
  /** Hidden numbers the listing writes out (`\{14}...`): the offset in `typed` they follow, and their 6 bytes */
  kept: { at: number; bytes: number[] }[];
  /** The body with Klive's own hidden numbers and DEF FN slots, ENTER last */
  bytes: number[];
  /** The block it came from */
  block: number;
};

/** One BASIC line of the source text, with the lines that belong to it */
export type ListingBlock = {
  /** Its number (after labels and auto-numbering); undefined when it has none it could get */
  number?: number;
  /** Where its number is written, when it has one written */
  numberSpan?: { line: number; startColumn: number; endColumn: number };
  /** The first source line of the block: its first comment or label line, or the line itself */
  firstLine: number;
  /** The source line the BASIC line starts on */
  startLine: number;
  /** Its last source line (continuation lines included) */
  endLine: number;
};

export type ListingHeader = {
  /** `#!name`: the tape name */
  name?: string;
  /** `#!autostart`: the line RUN starts from; undefined for none */
  autostart?: number;
  model: SinclairBasicModel;
  strict: boolean;
  labelMode: boolean;
  /** The source lines before the first block (directives, comments) */
  endLine: number;
};

export type SinclairListing = {
  /** The program's lines, sorted, one per number */
  lines: ListingLine[];
  /** Every BASIC line of the text, in text order */
  blocks: ListingBlock[];
  header: ListingHeader;
  /** The labels and the line numbers they stand for */
  labels: Map<string, number>;
  diagnostics: SinclairDiagnostic[];
  /** Whether a diagnostic is an error */
  hasErrors: boolean;
  /** The program as the ROM stores it, with Klive's own hidden numbers */
  program: Uint8Array;
};

export type ReadListingOptions = {
  /** The dialect when the listing has no `#!model` */
  model?: SinclairBasicModel;
};

/** The Unicode characters read as Spectrum codes */
const UNICODE_CODES: Record<string, number> = {
  "£": 0x60,
  "©": 0x7f,
  "\u259d": 0x81,
  "\u2598": 0x82,
  "\u2580": 0x83,
  "\u2597": 0x84,
  "\u2590": 0x85,
  "\u259a": 0x86,
  "\u259c": 0x87,
  "\u2596": 0x88,
  "\u259e": 0x89,
  "\u258c": 0x8a,
  "\u259b": 0x8b,
  "\u2584": 0x8c,
  "\u259f": 0x8d,
  "\u2599": 0x8e,
  "\u2588": 0x8f
};

/** A block graphic's code from its two-character drawing (left column, right column) */
function blockGraphic (left: string, right: string): number | undefined {
  const bits = (ch: string, top: number, bottom: number) =>
    ch === " " ? 0 : ch === "'" ? top : ch === "." ? bottom : ch === ":" ? top | bottom : undefined;
  const l = bits(left, 0x02, 0x08);
  const r = bits(right, 0x01, 0x04);
  return l === undefined || r === undefined ? undefined : 0x80 | l | r;
}

/** Characters a label's name cannot have (zmakebas: printable ASCII but space and colon) */
const LABEL_STOP = /[\s:]/;

/** A text line joined from its source lines, each character with where it was */
type LogicalLine = { text: string; positions: SourcePosition[]; startLine: number; endLine: number };

/**
 * Reads a listing
 * @param source The file's text
 */
export function readSinclairListing (source: string, options: ReadListingOptions = {}): SinclairListing {
  const diagnostics: SinclairDiagnostic[] = [];
  const sourceLines = source.split(/\r?\n/);
  const report = (
    code: string,
    line: number,
    startColumn: number,
    endColumn: number,
    args?: Record<string, string>,
    isWarning = false
  ) => diagnostics.push({ code, args, line, startColumn, endColumn: Math.max(endColumn, startColumn + 1), isWarning });

  // --- Pass 1: the directives, which hold for the whole listing
  const header: ListingHeader = { model: options.model ?? 48, strict: false, labelMode: false, endLine: 0 };
  let labelStart = 10;
  let labelStep = 2;
  let autostartText: { text: string; line: number; column: number } | undefined;
  let continued = false;
  sourceLines.forEach((text, index) => {
    const wasContinued = continued;
    continued = /(^|[^\\])(\\\\)*\\$/.test(text);
    if (wasContinued) return;
    const directive = /^(\s*)#!\s*(\w+)\s*(.*?)\s*$/.exec(text);
    if (!directive) return;
    const [, indent, name, value] = directive;
    const column = indent.length;
    const valueColumn = text.length - text.trimStart().length + text.trim().indexOf(value);
    const bad = () => report("S015", index, valueColumn, valueColumn + value.length, { directive: name, value });
    switch (name.toLowerCase()) {
      case "name": {
        const quoted = /^"(.*)"$/.exec(value);
        const tapeName = quoted ? quoted[1] : value;
        if (!tapeName) bad();
        else if (tapeName.length > 10) report("S016", index, valueColumn, valueColumn + value.length, { name: tapeName });
        else header.name = tapeName;
        break;
      }
      case "autostart":
        if (/^none$/i.test(value)) autostartText = undefined;
        else if (/^(\d+|@\S+)$/.test(value)) autostartText = { text: value, line: index, column: valueColumn };
        else bad();
        break;
      case "labels": {
        header.labelMode = true;
        for (const part of value.split(/\s+/).filter((p) => p)) {
          const option = /^(start|step)=(\d+)$/i.exec(part);
          if (!option) {
            bad();
            continue;
          }
          if (option[1].toLowerCase() === "start") labelStart = parseInt(option[2], 10);
          else labelStep = parseInt(option[2], 10);
        }
        break;
      }
      case "model":
        if (value === "48" || value === "128") header.model = value === "48" ? 48 : 128;
        else bad();
        break;
      case "strict":
        if (value) bad();
        header.strict = true;
        break;
      default:
        report("S014", index, column, column + 2 + name.length, { directive: name }, true);
    }
  });

  // --- Pass 2: the logical lines (continuations joined) and the blocks
  // --- `block` is undefined for a line holding only a label's definition (it labels the next one)
  type Pending = { logical: LogicalLine; block?: number };
  const pending: Pending[] = [];
  const blocks: ListingBlock[] = [];
  let firstOfBlock: number | undefined;
  let headerDone = false;
  for (let index = 0; index < sourceLines.length; index++) {
    const text = sourceLines[index];
    const trimmed = text.trim();
    if (!trimmed) {
      // --- A blank line ends the comments that would belong to the next line
      firstOfBlock = undefined;
      continue;
    }
    if (trimmed.startsWith("#!")) {
      // --- A directive is the header's, never a line's comment
      firstOfBlock = undefined;
      continue;
    }
    if (trimmed.startsWith("#")) {
      if (firstOfBlock === undefined) firstOfBlock = index;
      continue;
    }
    if (header.labelMode && /^@[^\s:]+:$/.test(trimmed)) {
      if (firstOfBlock === undefined) firstOfBlock = index;
      const column = text.length - text.trimStart().length;
      pending.push({
        logical: {
          text: trimmed,
          positions: Array.from(trimmed, (_, k) => ({ line: index, column: column + k })),
          startLine: index,
          endLine: index
        }
      });
      continue;
    }
    // --- A BASIC line, with the lines it continues on
    const logical: LogicalLine = { text: "", positions: [], startLine: index, endLine: index };
    let lineIndex = index;
    let column = text.length - text.trimStart().length;
    for (;;) {
      const lineText = sourceLines[lineIndex];
      const joins = /(^|[^\\])(\\\\)*\\$/.test(lineText);
      const end = joins ? lineText.length - 1 : lineText.length;
      for (let c = column; c < end; c++) {
        logical.text += lineText[c];
        logical.positions.push({ line: lineIndex, column: c });
      }
      if (!joins) break;
      if (lineIndex + 1 >= sourceLines.length) {
        report("S019", lineIndex, end, end + 1);
        break;
      }
      lineIndex++;
      column = sourceLines[lineIndex].length - sourceLines[lineIndex].trimStart().length;
    }
    logical.endLine = lineIndex;
    if (!headerDone) {
      header.endLine = firstOfBlock ?? index;
      headerDone = true;
    }
    blocks.push({ firstLine: firstOfBlock ?? index, startLine: index, endLine: lineIndex });
    pending.push({ logical, block: blocks.length - 1 });
    firstOfBlock = undefined;
    index = lineIndex;
  }
  if (!headerDone) header.endLine = sourceLines.length;

  // --- Pass 3: numbers and labels
  type Numbered = { logical: LogicalLine; block: number; number?: number; restAt: number };
  const numbered: Numbered[] = [];
  const labels = new Map<string, number>();
  const waitingLabels: { name: string; position: SourcePosition }[] = [];
  let current = labelStart - labelStep;
  for (const { logical, block } of pending) {
    const text = logical.text;
    let at = 0;
    // --- A label's definition
    if (header.labelMode) {
      const label = /^@([^\s:]+):\s*/.exec(text);
      if (label) {
        waitingLabels.push({ name: label[1], position: logical.positions[0] });
        at = label[0].length;
      }
    }
    if (block === undefined) continue;
    const numberMatch = (header.labelMode ? /^(\d+)(?:\+(\d+))?/ : /^(\d+)()/).exec(text.slice(at));
    let number: number | undefined;
    if (numberMatch) {
      const start = logical.positions[at];
      number = parseInt(numberMatch[1], 10);
      blocks[block].numberSpan = { line: start.line, startColumn: start.column, endColumn: start.column + numberMatch[0].length };
      if (numberMatch[2]) labelStep = parseInt(numberMatch[2], 10);
      if (number < 1 || number > 9999) {
        report("S006", start.line, start.column, start.column + numberMatch[1].length, { number: numberMatch[1] });
        number = undefined;
      } else {
        current = number;
      }
      at += numberMatch[0].length;
    } else if (header.labelMode) {
      current += labelStep;
      number = current;
      if (number > 9999) {
        report("S006", logical.positions[at].line, logical.positions[at].column, logical.positions[at].column + 1, { number: String(number) });
        number = undefined;
      }
    } else {
      const start = logical.positions[0];
      report("S005", start.line, start.column, start.column + 1);
      continue;
    }
    blocks[block].number = number;
    for (const waiting of waitingLabels.splice(0)) {
      if (labels.has(waiting.name)) {
        report("S010", waiting.position.line, waiting.position.column, waiting.position.column + 1 + waiting.name.length, { name: waiting.name });
        continue;
      }
      if (number !== undefined) labels.set(waiting.name, number);
    }
    while (at < text.length && /\s/.test(text[at])) at++;
    numbered.push({ logical, block, number, restAt: at });
  }
  for (const waiting of waitingLabels) {
    report("S018", waiting.position.line, waiting.position.column, waiting.position.column + 1 + waiting.name.length, { name: waiting.name });
  }
  // --- Labels by length, longest first, for "the longest defined label matching here"
  const labelNames = [...labels.keys()].sort((a, b) => b.length - a.length);

  // --- Pass 4: each line's text into units (escapes, labels, Unicode) and tokens
  const lines: ListingLine[] = [];
  numbered.forEach(({ logical, block, number, restAt }) => {
    const units: TokenUnit[] = [];
    const origins: SourcePosition[] = [];
    const text = logical.text;
    const pos = (i: number) => logical.positions[Math.min(i, logical.positions.length - 1)];
    const fail = (code: string, from: number, to: number, args?: Record<string, string>) => {
      const start = pos(from);
      const end = pos(to - 1);
      report(code, start.line, start.column, end.line === start.line ? end.column + 1 : start.column + 1, args);
    };
    // --- Trailing spaces are not part of the line, unless an escape holds them (`\  `)
    let end = text.length;
    while (end > restAt && /\s/.test(text[end - 1])) end--;
    for (let k = restAt; k < end; k++) {
      if (text[k] !== "\\") continue;
      if (text[k + 1] === "{") {
        const close = text.indexOf("}", k);
        k = close < 0 ? k : close;
      } else if (text[k + 1] === "\\" || text[k + 1] === "@" || text[k + 1] === "*" || /[a-u]/i.test(text[k + 1] ?? "")) {
        k++;
      } else {
        end = Math.max(end, Math.min(text.length, k + 3));
        k += 2;
      }
    }
    let ok = true;
    for (let i = restAt; i < end; ) {
      const ch = text[i];
      if (ch === "\\") {
        const next = text[i + 1];
        let code: number | undefined;
        let length = 2;
        if (next === "{") {
          const close = text.indexOf("}", i + 2);
          const body = close < 0 ? "" : text.slice(i + 2, close);
          const value = /^0x[0-9a-f]+$/i.test(body) ? parseInt(body, 16) : /^\d+$/.test(body) ? parseInt(body, 10) : NaN;
          if (close < 0 || !(value >= 0 && value <= 255)) {
            fail("S004", i, close < 0 ? end : close + 1, { escape: text.slice(i, close < 0 ? end : close + 1) });
            ok = false;
            break;
          }
          code = value;
          length = close + 1 - i;
        } else if (next === "\\") code = 0x5c;
        else if (next === "@") code = 0x40;
        else if (next === "*") code = 0x7f;
        else if (next !== undefined && /[a-u]/i.test(next)) {
          code = 0x90 + next.toLowerCase().charCodeAt(0) - 0x61;
          if (code >= 0xa3 && header.model === 128) {
            fail("S013", i, i + 2, { escape: `\\${next}` });
            ok = false;
            break;
          }
        } else if (next !== undefined) {
          code = blockGraphic(next, text[i + 2] ?? "");
          length = 3;
        }
        if (code === undefined) {
          fail("S003", i, Math.min(i + 2, end), { escape: text.slice(i, Math.min(i + 2, end)) });
          ok = false;
          break;
        }
        units.push({ code, raw: true });
        origins.push(pos(i));
        i += length;
        continue;
      }
      if (ch === "@" && header.labelMode) {
        const name = labelNames.find((l) => text.startsWith(l, i + 1));
        if (name === undefined) {
          let stop = i + 1;
          while (stop < end && !LABEL_STOP.test(text[stop])) stop++;
          fail("S009", i, stop, { name: text.slice(i + 1, stop) });
          ok = false;
          break;
        }
        for (const digit of String(labels.get(name))) {
          units.push({ code: digit.charCodeAt(0) });
          origins.push(pos(i));
        }
        i += 1 + name.length;
        continue;
      }
      const code = ch === "`" ? 0x60 : ch === "\t" ? 0x20 : ch.charCodeAt(0) <= 0x7f ? ch.charCodeAt(0) : UNICODE_CODES[ch];
      if (code === undefined) {
        fail("S002", i, i + 1, { char: ch });
        ok = false;
        break;
      }
      units.push({ code });
      origins.push(pos(i));
      i++;
    }
    if (!ok || number === undefined) return;
    if (units.length === 0) {
      const span = blocks[block].numberSpan;
      if (span) report("S021", span.line, span.startColumn, span.endColumn, { number: String(number) });
      return;
    }

    const options = { plus128: header.model === 128, dropSpaceBeforeKeyword: true };
    let full: ReturnType<typeof tokenizeUnits>;
    let typed: ReturnType<typeof tokenizeUnits>;
    try {
      full = tokenizeUnits(units, options, logical.startLine);
      typed = tokenizeUnits(units, { ...options, noHiddenNumbers: true }, logical.startLine);
    } catch (err) {
      if (!(err instanceof BasicTokenizeError) || err.code === undefined) throw err;
      const startUnit = err.unitStart ?? 0;
      const endUnit = Math.max((err.unitEnd ?? units.length) - 1, startUnit);
      const start = origins[startUnit] ?? pos(restAt);
      const last = origins[endUnit] ?? start;
      report(err.code, start.line, start.column, last.line === start.line ? last.column + 1 : start.column + 1, err.args);
      return;
    }

    // --- The hidden numbers written out: out of `typed`, into `kept`
    const typedBytes: number[] = [];
    const typedOrigins: SourcePosition[] = [];
    const kept: { at: number; bytes: number[] }[] = [];
    let inString = false;
    let inRem = false;
    for (let k = 0; k < typed.bytes.length; k++) {
      const byte = typed.bytes[k];
      const unit = units[typed.origins[k]];
      if (!unit.raw && byte === 0x22 && !inRem) inString = !inString;
      if (!inString && !inRem && byte === 0xea && !unit.raw) inRem = true;
      if (
        !inString &&
        !inRem &&
        unit.raw &&
        byte === 0x0e &&
        k + 6 <= typed.bytes.length &&
        typed.origins.slice(k, k + 6).every((o) => units[o].raw)
      ) {
        kept.push({ at: typedBytes.length, bytes: typed.bytes.slice(k, k + 6) });
        k += 5;
        continue;
      }
      typedBytes.push(byte);
      typedOrigins.push(origins[typed.origins[k]]);
    }
    typedBytes.push(0x0d);
    typedOrigins.push(pos(end - 1));
    lines.push({
      number,
      typed: typedBytes,
      typedOrigins,
      kept,
      bytes: [...full.bytes, 0x0d],
      block
    });
  });

  // --- Pass 5: in order, one line per number
  const sorted: ListingLine[] = [];
  let previous = 0;
  const byNumber = new Map<number, number>();
  for (const line of lines) {
    const span = blocks[line.block].numberSpan;
    const where = (code: string) => {
      const position = span ?? { line: blocks[line.block].startLine, startColumn: 0, endColumn: 1 };
      report(code, position.line, position.startColumn, position.endColumn, { number: String(line.number) }, !header.strict);
    };
    if (byNumber.has(line.number)) where("S008");
    else if (line.number < previous) where("S007");
    previous = Math.max(previous, line.number);
    if (byNumber.has(line.number)) sorted[byNumber.get(line.number)!] = line;
    else {
      byNumber.set(line.number, sorted.length);
      sorted.push(line);
    }
  }
  sorted.sort((a, b) => a.number - b.number);

  // --- The autostart line
  if (autostartText) {
    const { text, line, column } = autostartText;
    if (text.startsWith("@")) {
      const target = labels.get(text.slice(1));
      if (target === undefined) report("S017", line, column, column + text.length, { target: text });
      else header.autostart = target;
    } else {
      const target = parseInt(text, 10);
      if (target > 9999) report("S017", line, column, column + text.length, { target: text });
      else header.autostart = target;
    }
  }

  const program: number[] = [];
  for (const line of sorted) {
    program.push(line.number >> 8, line.number & 0xff, line.bytes.length & 0xff, line.bytes.length >> 8, ...line.bytes);
  }
  diagnostics.sort((a, b) => a.line - b.line || a.startColumn - b.startColumn);
  return {
    lines: sorted,
    blocks,
    header,
    labels,
    diagnostics,
    hasErrors: diagnostics.some((d) => !d.isWarning),
    program: new Uint8Array(program)
  };
}
