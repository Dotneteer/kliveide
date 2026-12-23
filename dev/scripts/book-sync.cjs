/**
 * What the scripts that copy the author's books into the website share: `sync-unraveling-book.cjs`
 * (Unraveling the ZX Spectrum Next) and `sync-z80-book.cjs` (Unraveling the Z80 CPU Programming).
 */
const { execFileSync } = require("node:child_process");
const { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } = require("node:fs");
const { join } = require("node:path");
const { REPO_ROOT } = require("./repo-root.cjs");

/** A cover's widths: the landing page's card, the book page, and the full-size link */
const COVER_WIDTHS = [240, 720, 1500];

/** The path, or an error that says what is missing */
function need(path, what) {
  if (!existsSync(path)) throw new Error(`${what} is missing: ${path}`);
  return path;
}

/** The first "# " heading of a chapter, without Pandoc's attributes */
function chapterTitle(file) {
  const line = readFileSync(need(file, "a chapter"), "utf8")
    .split("\n")
    .find((l) => l.startsWith("# "));
  if (!line) throw new Error(`no title in ${file}`);
  return line.slice(2).replace(/\s*\{[^}]*\}\s*$/, "").trim();
}

/** The PDF's page count, from poppler's pdfinfo (the books' object streams are compressed) */
function pageCount(pdf, previous) {
  try {
    const info = execFileSync("pdfinfo", [pdf], { encoding: "utf8" });
    return Number(/^Pages:\s+(\d+)/m.exec(info)[1]);
  } catch {
    if (previous) {
      console.warn(`pdfinfo is not available; keeping the recorded page count (${previous}).`);
      return previous;
    }
    throw new Error("install poppler (pdfinfo) to read the page count");
  }
}

/** Every .asm file under a folder */
function asmFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? asmFiles(join(dir, e.name)) : e.name.endsWith(".asm") ? [join(dir, e.name)] : []
  );
}

/** Replaces `target` with the examples folder, without what the OS and Klive leave in it */
function copyExamples(examples, target) {
  rmSync(target, { recursive: true, force: true });
  cpSync(examples, target, {
    recursive: true,
    filter: (src) => !/(^|[\\/])(\.DS_Store|KliveOutput|\.klive)$/.test(src)
  });
}

/** Writes the cover's web sizes, `cover-<width>.webp`, with the docs site's sharp */
async function writeCovers(cover, folder) {
  const sharp = require(join(REPO_ROOT, "docs", "node_modules", "sharp"));
  mkdirSync(folder, { recursive: true });
  for (const width of COVER_WIDTHS) {
    await sharp(cover).resize({ width }).webp({ quality: 82 }).toFile(join(folder, `cover-${width}.webp`));
  }
}

module.exports = { asmFiles, chapterTitle, copyExamples, need, pageCount, writeCovers };
