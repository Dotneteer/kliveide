// Lists a Commodore ROM (the C64's BASIC or a KERNAL, the 1541's DOS) through Klive's own 6502 disassembler
// (the D4-sanctioned source), decoded at the address the ROM runs at: BASIC at $A000, a KERNAL at $E000, the DOS
// at $C000 (`romKindOrigin`). Undocumented opcodes are listed as `.defb`, as the ROM annotation tools see them.
// Rows print the page offset first (what the sidecar's keys and the other tools use), then "@" and the address.
//
// Usage: node dev/ai/rom-annotations/tools/c64-dis.cjs <from hex> <to hex> [sidecar.dis]
// The ROM is the sidecar's source.fileName (a path under src/public/roms, `commodore/...`), else $ROM, else the
// default KERNAL (commodore/c64-kernal-901227-03.rom). With a sidecar, its regions shape the listing (data as
// .defb/.defw) and its labels head their rows; without, the whole page is code.
//
// With a coverage map (`npm run rom:annotations -- coverage c64`, .local/rom-annotations/coverage-c64-*.json) for
// the ROM, every row is marked: "x" fetched as code in the run, "r" only read as data, " " not touched.
//
// Operands are named: a jump or branch to a labelled offset of this chip by its label (a target in the other
// chip keeps its L<address>), and a zero-page or page 2-3 data operand by the C64's documented variable
// (`C64SysVars.ts`). NONAMES=1 lists bare addresses.
//
// Prints "OFFS @ADDR M BYTES INSTRUCTION"; grep -v '.def' leaves instruction starts.

const { existsSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const { registerTsRuntime } = require("../../../scripts/lib/ts-runtime.cjs");

const root = registerTsRuntime();
const { MemorySectionType } = require(join(root, "src/common/abstractions/MemorySection.ts"));
const { MemorySection } = require(join(root, "src/renderer/appIde/disassemblers/common-types.ts"));
const { M6502Disassembler } = require(join(root, "src/renderer/appIde/disassemblers/m6502-disassembler/m6502-disassembler.ts"));
const { createSysVarOperandLabelResolver } = require(join(root, "src/renderer/appIde/disassemblers/sys-var-operand-labels.ts"));
const { c64SysVars } = require(join(root, "src/emu/machines/commodore/c64/C64SysVars.ts"));
const { knownRomPageKind, romKindCpu, romKindOrigin, romPageIdentity } = require(join(root, "src/common/roms/romIdentity.ts"));

(async () => {
  const [from, to] = process.argv.slice(2, 4).map((x) => parseInt(x, 16));
  if (Number.isNaN(from) || Number.isNaN(to)) {
    console.error("Usage: node dev/ai/rom-annotations/tools/c64-dis.cjs <from hex> <to hex> [sidecar.dis]");
    process.exit(1);
  }
  const sidecarFile = process.argv[4];
  const sidecar = sidecarFile ? JSON.parse(readFileSync(sidecarFile, "utf8")) : undefined;
  const romName = sidecar?.source?.fileName ?? process.env.ROM ?? "commodore/c64-kernal-901227-03.rom";
  const bytes = new Uint8Array(readFileSync(join(root, "src/public/roms", romName)));
  const END = bytes.length - 1;
  const kind = knownRomPageKind(romPageIdentity(bytes));
  if (romKindCpu(kind) !== "m6502") throw new Error(`${romName} is not a known Commodore ROM (kind ${kind})`);
  const origin = romKindOrigin(kind);

  const types = {
    disassemble: MemorySectionType.Disassemble,
    bytes: MemorySectionType.ByteArray,
    words: MemorySectionType.WordArray,
    skip: MemorySectionType.Skip
  };
  const bank = sidecar?.banks?.["0"];
  const sections = bank
    ? bank.regions
        .filter((r) => r.start <= END)
        .map((r) => new MemorySection(origin + r.start, origin + Math.min(r.end, END), types[r.type] ?? MemorySectionType.ByteArray))
    : [new MemorySection(origin, origin + END, MemorySectionType.Disassemble)];
  const labels = new Map((bank?.localLabels ?? []).map((l) => [l.value, l.name]));

  // --- The coverage map of this chip, when there is one
  const chip = kind === "c64-basic" ? "basic" : kind === "c64-kernal" ? "kernal" : kind === "cbm-1541-dos" ? "dos" : undefined;
  const coverageFile = chip && join(root, ".local/rom-annotations", `coverage-c64-${chip}.json`);
  let mark = () => "";
  if (coverageFile && existsSync(coverageFile)) {
    const coverage = JSON.parse(readFileSync(coverageFile, "utf8"));
    if (coverage.rom === romName) {
      const code = new Set(coverage.code);
      const data = new Set(coverage.dataOnly);
      mark = (offset) => (code.has(offset) ? "x " : data.has(offset) ? "r " : "  ");
    }
  }

  const memory = new Uint8Array(origin + bytes.length);
  memory.set(bytes, origin);
  // --- Operand names: this chip's labels for jump targets, the documented variables for data
  // --- The C64's documented variables name the C64's chips only: the drive's RAM has no documented names
  const sysVarName = kind === "cbm-1541-dos" ? () => undefined : createSysVarOperandLabelResolver(c64SysVars);
  const operandLabelResolver = process.env.NONAMES
    ? undefined
    : (operand) =>
        operand.pragma === "L" || operand.pragma === "r"
          ? labels.get(operand.operandValue - origin)
          : sysVarName(operand);
  const d = new M6502Disassembler(sections, memory, undefined, { m6502Undocumented: false, operandLabelResolver });
  const out = await d.disassemble(origin, origin + END);
  for (const it of out.outputItems) {
    const offset = it.address - origin;
    if (offset < from || offset > to) continue;
    const label = labels.get(offset);
    if (label) console.log(`${label}:`);
    const ops = (it.opCodes ?? []).map((b) => b.toString(16).padStart(2, "0").toUpperCase()).join(" ");
    const at = `@${it.address.toString(16).padStart(4, "0").toUpperCase()} `;
    console.log(`${offset.toString(16).padStart(4, "0").toUpperCase()} ${at}${mark(offset)}${ops.padEnd(9)} ${it.instruction ?? ""}`);
  }
})();
