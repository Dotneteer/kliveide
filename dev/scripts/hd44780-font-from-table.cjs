#!/usr/bin/env node
/*
 * Reads the HD44780 A00 character table's dots from the raster the TEC-1G repository's cheat sheet carries, and
 * checks `src/common/frontPanel/hd44780Font.ts` against it (`dev/plans/TEC1G_PLAN.md` §3.5, D11).
 *
 *   pdfimages -f 3 -l 3 <TEC-1G>/Documentation/LCD_Cheat_Sheet.pdf <dir>/table   # writes <dir>/table-000.ppm
 *   node dev/scripts/hd44780-font-from-table.cjs <dir>/table-000.ppm [--print]
 *
 * The table image is 918 x 1098 pixels. Its column lines (the 16 code columns) and row lines were found by counting
 * dark pixels along each line; each glyph's dots sit on a 6-pixel pitch from its cell's top left, measured on FFh (all
 * dots). A dot is lit when the 3 x 3 pixels at its centre average darker than 140 of 255. The CGRAM column's "(n)"
 * labels are not glyphs and are skipped.
 */
const fs = require("node:fs");
const path = require("node:path");
const { REPO_ROOT } = require("./repo-root.cjs");

const X = [109, 158, 207, 256, 305, 354, 404, 453, 502, 551, 600, 650, 701, 750, 799, 848, 897];
const Y = [51, 113, 176, 239, 301, 364, 427, 489, 552, 615, 678, 740, 803, 866, 929, 991, 1054];
const DX = [12, 18, 24, 30, 37];
const DY = [4, 10, 16, 22, 29, 35, 41, 47];

function readPpm(file) {
  const data = fs.readFileSync(file);
  const header = data.toString("latin1", 0, 64).split("\n");
  if (header[0] !== "P6") throw new Error("not a binary PPM");
  const [w, h] = header[1].split(" ").map(Number);
  const offset = header[0].length + header[1].length + header[2].length + 3;
  return { w, h, gray: (x, y) => {
    const i = offset + 3 * (y * w + x);
    return (data[i] + data[i + 1] + data[i + 2]) / 3;
  } };
}

function readTable(file) {
  const { gray } = readPpm(file);
  const lit = (x, y) => {
    let sum = 0;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) sum += gray(x + dx, y + dy);
    return sum / 9 < 140;
  };
  const glyphs = [];
  for (let code = 0; code < 256; code++) {
    const c = code >> 4;
    const r = code & 0x0f;
    const empty = c < 2 || c === 8 || c === 9;
    let hex = "";
    for (const dy of DY) {
      let bits = 0;
      DX.forEach((dx, i) => {
        if (!empty && lit(X[c] + dx, Y[r] + dy)) bits |= 1 << (4 - i);
      });
      hex += bits.toString(16).padStart(2, "0");
    }
    glyphs.push(hex);
  }
  return glyphs;
}

if (require.main === module) {
  const file = process.argv[2];
  if (!file) {
    console.error("usage: node dev/scripts/hd44780-font-from-table.cjs <table-000.ppm> [--print]");
    process.exit(2);
  }
  const glyphs = readTable(file);
  if (process.argv.includes("--print")) {
    console.log(JSON.stringify(glyphs));
    process.exit(0);
  }
  const source = fs.readFileSync(path.join(REPO_ROOT, "src/common/frontPanel/hd44780Font.ts"), "utf8");
  const shipped = [...source.matchAll(/"([0-9a-f]{16})"/g)].map((m) => m[1]);
  const diff = glyphs.map((g, i) => (g === shipped[i] ? null : i.toString(16))).filter(Boolean);
  console.log(diff.length ? `differs at ${diff.join(", ")}` : "hd44780Font.ts matches the table");
  process.exit(diff.length ? 1 : 0);
}

module.exports = { readTable };
