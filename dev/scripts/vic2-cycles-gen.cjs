/*
 * Generates the VIC-II's per-cycle tables, `src/emu/machines/commodore/c64/wasm/c64/vic2-cycles.gen.c`
 * (`dev/plans/commodore/C64.md` §4). Klive's own description, written from the research pack
 * (`dev/research/commodore/C64_VIC_II.md` §2.3-§2.8, §4.1), never copied from an emulator.
 *
 * One table per line length - 63 (PAL 6569/8565), 64 (NTSC 6567R56A), 65 (NTSC 6567R8/8562, PAL-N 6572) -
 * and one entry per cycle, 1-based in the research and 0-based in the arrays:
 *   - x: the X coordinate at the start of the cycle's phi1 (§2.8);
 *   - phi1: the VIC's phi1 access (p = sprite pointer, s = sprite data, r = refresh, g = graphics, i = idle);
 *   - sprite: the sprite of a p or s access, also of the phi2 s-access of a p cycle and the cycle after it;
 *   - spriteBa: the sprites whose BA window covers the cycle (§2.7: BA falls three cycles before the
 *     sprite's p cycle and stays low through the cycle after it);
 *   - flags: the checks made in the cycle.
 *
 *   node dev/scripts/vic2-cycles-gen.cjs           writes the file
 *   node dev/scripts/vic2-cycles-gen.cjs --check   fails when the file is stale
 */
const { readFileSync, writeFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { REPO_ROOT } = require("./repo-root.cjs");

const OUTPUT = resolve(REPO_ROOT, "src/emu/machines/commodore/c64/wasm/c64/vic2-cycles.gen.c");

const PHI1 = { p: "VIC2_ACC_P", s: "VIC2_ACC_S", r: "VIC2_ACC_R", g: "VIC2_ACC_G", i: "VIC2_ACC_I" };

/*
 * The line layouts. `p` is the cycle of each sprite's p-access (sprite 0 first). `xAt1` is X at cycle 1;
 * `xStall` lists cycles whose X repeats the previous cycle's (the 65-cycle chips stall at $184, §2.8);
 * `xWrap` is the first X that never occurs. The check cycles are §2.3/§2.4's.
 */
const LAYOUTS = {
  63: {
    name: "Pal",
    p: [58, 60, 62, 1, 3, 5, 7, 9],
    xAt1: 0x194,
    xWrap: 0x1f8,
    xStall: [],
    spriteDma1: 55,
    spriteDma2: 56,
    spriteDisplay: 58
  },
  64: {
    name: "NtscOld",
    p: [59, 61, 63, 1, 3, 5, 7, 9],
    xAt1: 0x19c,
    xWrap: 0x200,
    xStall: [],
    spriteDma1: 56,
    spriteDma2: 57,
    spriteDisplay: 59
  },
  65: {
    name: "Ntsc",
    p: [59, 61, 63, 65, 2, 4, 6, 8],
    xAt1: 0x19c,
    xWrap: 0x200,
    xStall: [63],
    spriteDma1: 56,
    spriteDma2: 57,
    spriteDisplay: 59
  }
};

/* The flag bits; vic2.c defines the same names */
const FLAGS = {
  BADLINE_BA: 0x0001, // cycles 12-54: a badline pulls BA low (§2.6)
  C_ACCESS: 0x0002, // cycles 15-54: a badline's c-access in phi2 (§2.3)
  VC_LOAD: 0x0004, // cycle 14: VC <- VCBASE, VMLI <- 0, RC <- 0 on a badline (§3.2 rule 2)
  RC_UPDATE: 0x0008, // cycle 58: RC = 7 -> idle, VCBASE <- VC; RC++ in display state (§3.2 rule 5)
  VBORDER: 0x0010, // cycles 63 and 1: the vertical border comparisons (§3.5 rules 2-3; cycle 1 too, before the
  //                  CPU's write in it: the testprogs' denrsel-1/2 open the border clearing DEN there)
  LINE_START: 0x0020, // cycle 1: the raster counter moves (§5.1)
  MCBASE: 0x0040, // cycle 16: MCBASE <- MC where the expansion flip-flop is set; DMA off at 63 (§4.1 rules 7-8)
  SPRITE_DMA1: 0x0080, // the first sprite DMA check and the Y-expansion toggle (§4.1 rules 2-3)
  SPRITE_DMA2: 0x0100, // the second sprite DMA check (§4.1 rule 3)
  SPRITE_DISPLAY: 0x0200, // MC <- MCBASE and the sprite display check (§4.1 rule 4)
  CRUNCH: 0x0400 // cycle 15: clearing MxYE in its phi2 crunches the sprite (§4.2)
};

function wrap(cycle, length) {
  return ((cycle - 1 + length) % length) + 1;
}

function layoutTable(length) {
  const layout = LAYOUTS[length];
  const cycles = [];
  for (let c = 1; c <= length; c++) {
    cycles.push({ phi1: c >= 11 && c <= 15 ? "r" : c >= 16 && c <= 55 ? "g" : "i", sprite: 0xff, phi2Sprite: 0xff, spriteBa: 0, flags: 0, x: 0 });
  }
  layout.p.forEach((p, n) => {
    const at = cycles[p - 1];
    at.phi1 = "p";
    at.sprite = n;
    at.phi2Sprite = n;
    const next = cycles[wrap(p + 1, length) - 1];
    next.phi1 = "s";
    next.sprite = n;
    next.phi2Sprite = n;
    for (let c = p - 3; c <= p + 1; c++) cycles[wrap(c, length) - 1].spriteBa |= 1 << n;
  });
  const set = (cycle, flag) => (cycles[cycle - 1].flags |= flag);
  for (let c = 12; c <= 54; c++) set(c, FLAGS.BADLINE_BA);
  for (let c = 15; c <= 54; c++) set(c, FLAGS.C_ACCESS);
  set(14, FLAGS.VC_LOAD);
  set(58, FLAGS.RC_UPDATE);
  set(63, FLAGS.VBORDER);
  set(1, FLAGS.VBORDER);
  set(1, FLAGS.LINE_START);
  set(16, FLAGS.MCBASE);
  set(15, FLAGS.CRUNCH);
  set(layout.spriteDma1, FLAGS.SPRITE_DMA1);
  set(layout.spriteDma2, FLAGS.SPRITE_DMA2);
  set(layout.spriteDisplay, FLAGS.SPRITE_DISPLAY);
  // --- X: +8 per cycle from cycle 1, wrapping at xWrap, holding still in a stall cycle
  let x = layout.xAt1;
  for (let c = 1; c <= length; c++) {
    if (c > 1 && !layout.xStall.includes(c)) x = (x + 8) % 0x200;
    if (x >= layout.xWrap && x < 0x200) x -= layout.xWrap;
    cycles[c - 1].x = x;
  }
  // --- PAL: X wraps inside cycle 13 ($1F4-$1F7, then $000-$003): cycle 14 starts at $004 (§2.8)
  if (length === 63) {
    for (let c = 14; c <= length; c++) cycles[c - 1].x = 0x004 + 8 * (c - 14);
  }
  return cycles;
}

function generate() {
  const lines = [
    "/*",
    " * The VIC-II's per-cycle tables. GENERATED by `dev/scripts/vic2-cycles-gen.cjs` from Klive's own",
    " * description of `dev/research/commodore/C64_VIC_II.md` §2; do not edit.",
    " */",
    ""
  ];
  for (const length of [63, 64, 65]) {
    const { name } = LAYOUTS[length];
    lines.push(`static const Vic2Cycle vic2Cycles${name}[${length}] = {`);
    layoutTable(length).forEach((c, i) => {
      const flags = Object.entries(FLAGS)
        .filter(([, bit]) => c.flags & bit)
        .map(([key]) => `VIC2_F_${key}`);
      const sprite = c.sprite === 0xff ? "0xff" : String(c.sprite);
      const phi2Sprite = c.phi2Sprite === 0xff ? "0xff" : String(c.phi2Sprite);
      lines.push(
        `  /* ${String(i + 1).padStart(2)} */ { 0x${c.x.toString(16).padStart(3, "0")}, ${PHI1[c.phi1]}, ${sprite}, ${phi2Sprite}, 0x${c.spriteBa
          .toString(16)
          .padStart(2, "0")}, ${flags.length ? flags.join(" | ") : "0"} },`
      );
    });
    lines.push("};", "");
  }
  return lines.join("\n");
}

if (require.main === module) {
  const text = generate();
  if (process.argv.includes("--check")) {
    const current = readFileSync(OUTPUT, "utf8");
    if (current !== text) {
      console.error(`${OUTPUT} is stale: run node dev/scripts/vic2-cycles-gen.cjs`);
      process.exit(1);
    }
    console.log("vic2-cycles.gen.c is current");
  } else {
    writeFileSync(OUTPUT, text);
    console.log(`Wrote ${OUTPUT}`);
  }
}

module.exports = { generate, layoutTable, FLAGS, LAYOUTS };
