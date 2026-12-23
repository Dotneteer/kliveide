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

/**
 * Writes the pages of a PDF that show the given figures ("5.1"), as `page-5-1.webp`, 1100 pixels wide.
 * A page is found by its figure's caption, so a new edition whose pages moved needs no change here.
 */
async function writeFigurePages(pdf, figures, folder) {
  const sharp = require(join(REPO_ROOT, "docs", "node_modules", "sharp"));
  // --- pdftotext ends each page with a form feed
  const pages = execFileSync("pdftotext", [pdf, "-"], { encoding: "utf8", maxBuffer: 1 << 26 }).split("\f");
  mkdirSync(folder, { recursive: true });
  for (const figure of figures) {
    const page = pages.findIndex((text) => text.split("\n").some((l) => l.startsWith(`Figure ${figure}:`))) + 1;
    if (!page) throw new Error(`no page with Figure ${figure} in ${pdf}`);
    const png = execFileSync("pdftoppm", ["-png", "-r", "200", "-f", String(page), "-l", String(page), pdf], {
      maxBuffer: 1 << 26
    });
    await sharp(png).resize({ width: 1100 }).webp({ quality: 80 }).toFile(join(folder, figurePageName(figure)));
  }
}

/** The picture's file name of the page with a figure */
function figurePageName(figure) {
  return `page-${figure.replace(".", "-")}.webp`;
}

module.exports = { asmFiles, chapterTitle, copyExamples, need, pageCount, writeCovers, writeFigurePages };
