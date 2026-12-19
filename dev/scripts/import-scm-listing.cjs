#!/usr/bin/env node
/*
 * Imports the Southern Cross Monitor 1.8's own TASM listing into the shipped ROM sidecar,
 * `src/public/roms/sc-scm18.rom.dis` (`dev/plans/SOUTHERN_CROSS_PLAN.md` D10(a); the rules are
 * `dev/ai/rom-annotations/sc-authoring-guide.md`). The listing is upstream's
 * `SouthernCrossSBC_Monitor/SCMonitorV18/SCM18-SC/SCM18-SC.lst` (MIT, Craig R. S. Jones); fetch it
 * at the commit `SOURCE_CODE` names and pass its path:
 *
 *   node dev/scripts/import-scm-listing.cjs <SCM18-SC.lst>
 *   node dev/scripts/import-scm-listing.cjs --tec1f <SCM18-TEC-1F.lst>   # the TEC-1F build (TEC1_PLAN.md D10)
 *   npm run rom:annotations            # formats the file and regenerates the CRC index
 *
 * What it takes from the listing, and nothing else:
 * - every label that has an address in the ROM ($0000-$1FFF), at that address;
 * - the comment lines in front of a statement, as that statement's synopsis (separator lines dropped);
 * - a statement's own comment, as its end-of-line comment;
 * - `.DB`/`.DW`/`.TEXT` statements as data regions (`words` for `.DW`, `text` for a `.DB` with a
 *   string, `bytes` otherwise); the bytes no statement emits are `fill` (or `bytes`) regions.
 * Labels that only `JP`/`JR`/`DJNZ` reach and have no comment block of their own are the page's
 * `jumpLabels`: places inside a routine, not routines (README, level 2).
 *
 * The listing's bytes must equal the ROM's, or nothing is written. Every entry is `source`.
 */
const fs = require("fs");
const path = require("path");

const { REPO_ROOT: ROOT } = require("./repo-root.cjs");
// --- `--tec1f`: the same monitor's TEC-1F build, from its own listing in the same repository and commit
const TEC1F = process.argv[2] === "--tec1f";
const ROM_NAME = TEC1F ? "tec1-scm18-1f.rom" : "sc-scm18.rom";
const ROM_PATH = path.join(ROOT, "src/public/roms", ROM_NAME);
const OUT_PATH = `${ROM_PATH}.dis`;
const SOURCE_CODE = {
  repository: "https://github.com/crsjones/Southern-Cross-Computer-z80",
  tag: "SCM 1.8",
  commit: "68b56124612e7f3557c5a530d1bba38b2205aebb",
  file: TEC1F
    ? "SouthernCrossSBC_Monitor/SCMonitorV18/SCM18-TEC-1F/SCM18-TEC-1F.lst"
    : "SouthernCrossSBC_Monitor/SCMonitorV18/SCM18-SC/SCM18-SC.lst"
};
const ROM_SIZE = 0x2000;
const MAX_LABEL = 16;

const listingPath = process.argv[TEC1F ? 3 : 2];
if (!listingPath) {
  console.error("usage: node dev/scripts/import-scm-listing.cjs [--tec1f] <SCM18-SC.lst | SCM18-TEC-1F.lst>");
  process.exit(2);
}
const rom = fs.readFileSync(ROM_PATH);

// --- The listing's statements: `NNNN   AAAA BB BB BB BB source`; a `~` after the address marks
// --- a line conditional assembly left out, a line with no source carries more of the bytes above
const LINE = /^(\d{4})[ +]  ([0-9A-F]{4})([ ~])((?:[0-9A-F]{2} ){0,4})\s*(.*)$/;
const statements = [];
for (const raw of fs.readFileSync(listingPath, "latin1").split(/\r?\n/)) {
  if (!/^\d{4}[ +]  [0-9A-F]{4}[ ~]/.test(raw)) continue;
  const fields = raw.slice(0, 24);
  if (fields[11] === "~") continue;
  const address = parseInt(raw.slice(7, 11), 16);
  const bytes = raw
    .slice(12, 24)
    .trim()
    .split(/\s+/)
    .filter((b) => /^[0-9A-F]{2}$/.test(b))
    .map((b) => parseInt(b, 16));
  const source = raw.length > 24 ? raw.slice(24) : "";
  const lineNo = raw.slice(0, 4);
  const last = statements[statements.length - 1];
  if (last && last.lineNo === lineNo && source.trim() === "" && bytes.length) {
    last.bytes.push(...bytes);
    continue;
  }
  statements.push({ lineNo, address, bytes, source });
}

// --- The bytes must be the ROM's
let checked = 0;
for (const s of statements) {
  s.bytes.forEach((b, i) => {
    const a = s.address + i;
    if (a >= ROM_SIZE) return;
    if (rom[a] !== b) {
      console.error(`The listing does not match the ROM at $${a.toString(16)}: ${b} vs ${rom[a]}`);
      process.exit(1);
    }
    checked++;
  });
}

/** Splits a source line into label, operation, operands and comment (`;` outside quotes) */
function parseSource(text) {
  let comment;
  let code = text;
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') quoted = !quoted;
    else if (ch === "'" && !quoted && text[i + 2] === "'") i += 2;
    else if (ch === ";" && !quoted) {
      code = text.slice(0, i);
      comment = text.slice(i + 1);
      break;
    }
  }
  const m = /^([A-Za-z_][A-Za-z0-9_]*)?:?\s*(\S+)?\s*(.*?)\s*$/.exec(code);
  return { label: m[1], op: (m[2] ?? "").toUpperCase(), operands: m[3] ?? "", comment: comment?.trim() };
}

const labels = new Map(); // address -> name
const lineAnnotations = new Map(); // address -> { synopsis, comment }
const dataStatements = []; // { start, end, type }
const commentedLabels = new Set();
let pendingBlock = [];

/*
 * Synopses Klive writes for the labels the source leaves without a comment block (provenance
 * `observed`, read from the code at the label and from the code that uses it): second entry points into a
 * commented routine, and the data its routines point at.
 */
const AUTHORED_SC = {
  0x008e: "A HALT on its own: the CPU waits here for a reset or an interrupt.",
  0x03b8: 'The board name PCBTYP points HL at: the zero-terminated string "SC-1".',
  0x03bd: "The board type PCBTYP returns in A: 01h, the Southern Cross.",
  0x03be: 'The version string VERS points HL at: the zero-terminated "1.8".',
  0x03c2: "The version VERS returns in A, in BCD: 18h, version 1.8.",
  0x03c3: 'The keyboard name KBDTYP points HL at: the zero-terminated "Hardware".',
  0x03cc: "The keyboard type KBDTYP returns in A: 01h, the 74C923 encoder.",
  0x03fc:
    "CONVHI's second entry, after its four RLCAs: converts the low nybble of A to its\n" +
    "seven-segment pattern. Entry and exit as CONVHI.",
  0x0bbb: "The LOSE tune for MUSIC, which the code at $0B8E plays: seven note bytes, the last 1Fh.",
  0x0d0f:
    "The clock's key menu for MENU: 4 entries, the keys Fn, AD, + and - (10h-13h), then their\n" +
    "handlers CLKEXT, SETCLK, CALKEY and CALKEY.",
  0x12ea: "SPCBUF's second entry: stores A at (HL) and moves HL on.\nEntry: A, HL.\nExit: HL one higher.",
  0x12fb: "WRDOUT's second entry: sends the two characters at HL to the serial port (see WRDOUT).",
  0x12fe: "WRDOUT's third entry: sends the one character at HL to the serial port (see WRDOUT)."
};
/*
 * The same 13 labels in the TEC-1F build, read from its own code (`TEC1_PLAN.md` D10): other addresses, and PCBTYP
 * returns "TEC-1F" and 02h.
 */
const AUTHORED_TEC1F = {
  0x008b:
    "A HALT on its own: the CPU waits here for a reset or an interrupt. The cold start puts\n" +
    "its address in SYSERR, so an invalid system call ends here.",
  0x03b8: 'The board name PCBTYP points HL at: the zero-terminated string "TEC-1F".',
  0x03bf: "The board type PCBTYP returns in A: 02h, the TEC-1F.",
  0x03c0: 'The version string VERS points HL at: the zero-terminated "1.8".',
  0x03c4: "The version VERS returns in A, in BCD: 18h, version 1.8.",
  0x03c5: 'The keyboard name KBDTYP points HL at: the zero-terminated "Hardware".',
  0x03ce: "The keyboard type KBDTYP returns in A: 01h, the 74C923 encoder.",
  0x03fe:
    "CONVHI's second entry, after its four RLCAs: converts the low nybble of A to its\n" +
    "seven-segment pattern. Entry and exit as CONVHI.",
  0x0bdb: "The LOSE tune for MUSIC, which the code at $0BAE plays: seven note bytes, the last 1Fh.",
  0x0d2f:
    "The clock's key menu for MENU: 4 entries, the keys Fn, AD, + and - (10h-13h), then their\n" +
    "handlers CLKEXT, SETCLK, CALKEY and CALKEY.",
  0x130a: "SPCBUF's second entry: stores A at (HL) and moves HL on.\nEntry: A, HL.\nExit: HL one higher.",
  0x131b: "WRDOUT's second entry: sends the two characters at HL to the serial port (see WRDOUT).",
  0x131e: "WRDOUT's third entry: sends the one character at HL to the serial port (see WRDOUT)."
};
const AUTHORED = TEC1F ? AUTHORED_TEC1F : AUTHORED_SC;

const isSeparator = (line) => /^[-=*_ ]*$/.test(line);
const annotation = (address) => {
  if (!lineAnnotations.has(address)) lineAnnotations.set(address, {});
  return lineAnnotations.get(address);
};

for (const s of statements) {
  const trimmed = s.source.trim();
  if (trimmed.startsWith(";")) {
    const text = trimmed.slice(1).trim();
    if (!isSeparator(text)) pendingBlock.push(text);
    continue;
  }
  if (trimmed.startsWith("#") || trimmed === "") {
    if (trimmed === "") pendingBlock.length && pendingBlock.push("");
    continue;
  }
  const { label, op, operands, comment } = parseSource(s.source);
  const inRom = s.address < ROM_SIZE;
  const emits = s.bytes.length > 0;
  const isDirective = op.startsWith(".");
  // --- A label: a name at the line's start, on a statement that is not an equate or a reservation
  if (label && inRom && op !== ".EQU" && op !== ".BLOCK" && op !== "=") {
    if (label.length > MAX_LABEL) {
      console.error(`Label too long for a sidecar: ${label}`);
      process.exit(1);
    }
    labels.set(s.address, label);
  }
  if (!inRom || (!emits && !label) || op === ".EQU" || op === ".BLOCK" || op === "=") {
    // --- An .ORG, an equate, a RAM variable: its comment block belongs to nothing in the ROM
    // --- (a block in front of an .ORG belongs to the statement after it: the jump table's title)
    if (op === ".EQU" || op === ".BLOCK") pendingBlock = [];
    continue;
  }
  const block = pendingBlock.join("\n").replace(/^\n+|\n+$/g, "").replace(/\n{2,}/g, "\n");
  pendingBlock = [];
  if (block) {
    annotation(s.address).synopsis = block;
    if (label) commentedLabels.add(s.address);
  }
  if (comment) {
    const a = annotation(s.address);
    a.comment = a.comment ? `${a.comment}; ${comment}` : comment;
  }
  if (isDirective && emits) {
    const type = op === ".DW" || op === ".WORD" ? "words" : /"/.test(operands) || op === ".TEXT" ? "text" : "bytes";
    dataStatements.push({ start: s.address, end: s.address + s.bytes.length - 1, type });
  }
}

// --- A label with no block but a comment of its own takes that comment as its synopsis (GETOUT);
// --- the labels the source leaves bare get Klive's (AUTHORED)
const observedLines = new Set();
for (const address of labels.keys()) {
  const a = lineAnnotations.get(address);
  if (a?.synopsis) continue;
  if (AUTHORED[address] !== undefined) {
    if (a) throw new Error(`$${address.toString(16)} has a source annotation: AUTHORED would mix provenances`);
    annotation(address).synopsis = AUTHORED[address];
    observedLines.add(address);
  } else if (a?.comment) {
    a.synopsis = a.comment;
    delete a.comment;
    commentedLabels.add(address);
  }
}

// --- Covered bytes: the code statements and the data statements
const kind = new Array(ROM_SIZE).fill(undefined);
for (const s of statements) {
  const { op } = parseSource(s.source);
  if (!s.bytes.length || op.startsWith(".")) continue;
  for (let i = 0; i < s.bytes.length && s.address + i < ROM_SIZE; i++) kind[s.address + i] = "disassemble";
}
for (const d of dataStatements) for (let a = d.start; a <= d.end; a++) kind[a] = d.type;
// --- Bytes no statement emits: one filler byte becomes `fill`, anything else `bytes`
for (let a = 0; a < ROM_SIZE; ) {
  if (kind[a] !== undefined) {
    a++;
    continue;
  }
  let b = a;
  while (b + 1 < ROM_SIZE && kind[b + 1] === undefined) b++;
  const run = rom.subarray(a, b + 1);
  const gap = run.every((v) => v === run[0]) && run.length > 1 ? "fill" : "bytes";
  for (let i = a; i <= b; i++) kind[i] = gap;
  a = b + 1;
}

// --- Regions: runs of one kind. Tables that touch and share a kind are one region, as the IDE merges
// --- them anyway (README, "Regions that touch merge"); each table's label and synopsis mark its start
const regions = [];
for (let a = 0; a < ROM_SIZE; ) {
  let b = a;
  while (b + 1 < ROM_SIZE && kind[b + 1] === kind[a]) b++;
  const k = kind[a];
  const region = { start: a, end: b, type: k === "disassemble" ? "disassemble" : k === "words" ? "words" : "bytes" };
  if (k === "text" || k === "fill") region.decode = k;
  regions.push(region);
  a = b + 1;
}

// --- The page is a 16K bank to the IDE: the last region runs to its end, or the IDE fills $2000-$3FFF
// --- with a default code region and decodes past the ROM (as the ZX81's sidecar, which is 8K too)
const lastRegion = regions[regions.length - 1];
if (lastRegion.type === "disassemble") regions.push({ start: ROM_SIZE, end: 0x3fff, type: "bytes", decode: "fill" });
else lastRegion.end = 0x3fff;

// --- Which labels are routines: called, in a table (`.DW`), a restart, a data label, or commented
const called = new Set();
const jumped = new Set();
for (const s of statements) {
  const { op, operands } = parseSource(s.source);
  const target = labelByName(operands.split(",").pop().trim());
  if (target === undefined) continue;
  if (op === "CALL" || op === ".DW" || op === "LD") called.add(target);
  else if (op === "JP" || op === "JR" || op === "DJNZ") jumped.add(target);
}
for (const s of statements) {
  const { op, operands } = parseSource(s.source);
  if (op !== ".DW") continue;
  for (const name of operands.split(",")) {
    const target = labelByName(name.trim());
    if (target !== undefined) called.add(target);
  }
}
function labelByName(name) {
  for (const [address, label] of labels) if (label === name) return address;
  return undefined;
}
const jumpLabels = [...labels.keys()]
  .filter((a) => kind[a] === "disassemble" && a !== 0 && !called.has(a) && !commentedLabels.has(a))
  .sort((x, y) => x - y);

// --- The sidecar
const provenance = {};
const localLabels = [...labels.entries()].sort((x, y) => x[0] - y[0]).map(([value, name]) => ({ name, value }));
for (const l of localLabels) provenance[`0:${l.value}:label`] = "source";
const line = {};
for (const [address, a] of [...lineAnnotations.entries()].sort((x, y) => x[0] - y[0])) {
  if (!a.synopsis && !a.comment) continue;
  line[String(address)] = a;
  provenance[`0:${address}:line`] = observedLines.has(address) ? "observed" : "source";
}
for (const r of regions) if (r.type !== "disassemble") provenance[`0:${r.start}:region`] = "source";

const crc32 = (() => {
  let table = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  let crc = 0xffffffff;
  for (const b of rom) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, "0");
})();

const sidecar = {
  schemaVersion: 3,
  machine: "rom",
  source: { fileName: ROM_NAME },
  sourceCode: SOURCE_CODE,
  authoring: "dev/ai/rom-annotations/README.md",
  // --- What `npm run rom:annotations -- level` measures for the import (2026-12-18); re-check after a re-import
  level: 2,
  pages: { 0: { crc32, name: TEC1F ? "Southern Cross Monitor 1.8 (TEC-1F)" : "Southern Cross Monitor 1.8", jumpLabels } },
  banks: { 0: { offsetIndex: 0, regions, localLabels, lineAnnotations: line } },
  provenance
};
fs.writeFileSync(OUT_PATH, JSON.stringify(sidecar, null, 2) + "\n");
console.log(
  `${checked} bytes checked; ${localLabels.length} labels (${jumpLabels.length} jump labels), ` +
    `${Object.keys(line).length} line annotations, ${regions.length} regions -> ${path.relative(ROOT, OUT_PATH)}`
);
