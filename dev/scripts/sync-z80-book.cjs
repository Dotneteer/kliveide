/**
 * Copies "Unraveling the Z80 CPU Programming" from the book's own repository into the website.
 *
 * The book is written and built elsewhere (unraveling-z80) and sold on Amazon; the website publishes
 * its free sample, its cover and one zip with its two example projects. Run this whenever a new
 * edition of the sample is built (`make sample` there) or the examples change:
 *
 *   node dev/scripts/sync-z80-book.cjs [<unraveling-z80 folder>]   (default: ../unraveling-z80)
 *
 * It writes, all tracked:
 *   docs/public/books/unraveling-the-z80-cpu-programming-sample.pdf   the free sample
 *   docs/books/unraveling-z80/examples/{spectrum48,southern-cross}/   the example projects
 *   docs/books/unraveling-z80/cover.png                               the cover's source picture
 *   docs/public/images/books/unraveling-z80/cover-*.webp              the cover, at the site's sizes
 *   docs/public/images/books/unraveling-z80/page-*.webp              the sample's pages the book page shows
 *   docs/books/unraveling-z80/book.json                               the facts a page about the book shows
 *
 * The full English book is never copied. The full Hungarian book, a free PDF, is on the site too
 * (docs/public/books/unraveling-the-z80-cpu-programming-hu.pdf), but not from here: the book repository's
 * "Publish to Klive IDE" workflow copies it. The examples zip is not written here: `build-doc-assets.cjs` builds
 * it on every docs build (docs/books/unraveling-z80/README.md).
 */
const { execFileSync } = require("node:child_process");
const { cpSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } = require("node:fs");
const { basename, dirname, join, resolve } = require("node:path");
const { asmFiles, chapterTitle, copyExamples, need, pageCount, writeCovers, writeFigurePages } = require("./book-sync.cjs");
const { cleanProjectFile } = require("./build-doc-assets.cjs");
const { REPO_ROOT } = require("./repo-root.cjs");

const SOURCE = resolve(process.argv[2] ?? join(REPO_ROOT, "..", "unraveling-z80"));
const BOOK_DIR = join(REPO_ROOT, "docs", "books", "unraveling-z80");
const SAMPLE_NAME = "unraveling-the-z80-cpu-programming-sample.pdf";
const SAMPLE = join(REPO_ROOT, "docs", "public", "books", SAMPLE_NAME);
const COVERS = join(REPO_ROOT, "docs", "public", "images", "books", "unraveling-z80");
/** The example projects, in the book's order: the folder and the machine it runs on */
const PROJECTS = [
  { folder: "spectrum48", machine: "ZX Spectrum 48K" },
  { folder: "southern-cross", machine: "Southern Cross" }
];

/**
 * The figures whose pages the book's page shows, all in the sample. Each has a caption in the landing
 * catalog, `z80Page.look.<figure, with "-">` (docs/landing/z80-book.ts lists the same figures).
 */
const SHOWN_FIGURES = ["2.1", "5.1", "5.4", "13.5"];

/**
 * A project's samples in menu order. The menu's table in the entry file names each sample's module
 * (`.defw RedBorder.run`); the module's file starts with `; Sample: <title>`, and its folder
 * with the chapter's number.
 */
function readSamples(project) {
  const code = join(project, "code");
  const main = readFileSync(need(join(code, "main.kz80.asm"), "a project's main file"), "utf8");
  const modules = {};
  for (const file of asmFiles(join(code, "samples"))) {
    const text = readFileSync(file, "utf8");
    const module = /^\.module (\w+)/m.exec(text)?.[1];
    const title = /^; Sample: (.+)$/m.exec(text)?.[1].trim();
    const chapter = Number(/^\d+/.exec(basename(dirname(file)))?.[0]);
    if (!module || !title || !chapter) throw new Error(`no module, title or chapter number for ${file}`);
    modules[module] = { chapter, title };
  }
  const samples = [...main.matchAll(/^\s*\.defw (?:\w+\.title,\s*)?(\w+)\.run\b/gm)].map(([, module]) => {
    if (!modules[module]) throw new Error(`no sample file for ${module} in ${project}`);
    return modules[module];
  });
  if (samples.length !== Object.keys(modules).length) {
    throw new Error(`${project}: ${Object.keys(modules).length} sample files, but ${samples.length} in the menu`);
  }
  return samples;
}

async function main() {
  need(SOURCE, "the book's repository");
  const meta = JSON.parse(readFileSync(need(join(SOURCE, "book", "book.json"), "book/book.json"), "utf8"));
  const sampleSource = need(join(SOURCE, "build", SAMPLE_NAME), "the free sample (run `make sample` there)");
  // `make sample` builds the full book first; only its page count is used
  const fullBook = need(join(SOURCE, "build", "book.pdf"), "the built book (run `make sample` there)");
  const examples = need(join(SOURCE, "examples"), "the examples folder");
  const projects = PROJECTS.map(({ folder, machine }) => {
    const project = need(join(examples, folder), "an example project");
    need(join(project, "klive.project"), "a project file");
    return { folder, machine, samples: readSamples(project) };
  });

  // --- The free sample
  mkdirSync(dirname(SAMPLE), { recursive: true });
  cpSync(sampleSource, SAMPLE);

  // --- The examples. The project files lose the author's own state here, not only in the zip: Klive
  //     rewrites it whenever the project is open, and that is no change of the book
  copyExamples(examples, join(BOOK_DIR, "examples"));
  for (const { folder } of PROJECTS) {
    const file = join(BOOK_DIR, "examples", folder, "klive.project");
    writeFileSync(file, cleanProjectFile(readFileSync(file, "utf8")) + "\n");
  }

  // --- The cover is the sample's first page: 6" x 9" at 300 DPI is 1800 x 2700
  const cover = join(BOOK_DIR, "cover.png");
  execFileSync("pdftoppm", ["-png", "-r", "300", "-f", "1", "-l", "1", "-singlefile", SAMPLE, cover.slice(0, -4)]);
  await writeCovers(cover, COVERS);

  // --- The pages the book's page shows
  await writeFigurePages(SAMPLE, SHOWN_FIGURES, COVERS);

  // --- The facts a page about the book shows
  const factsFile = join(BOOK_DIR, "book.json");
  const previous = existsSync(factsFile) ? JSON.parse(readFileSync(factsFile, "utf8")) : undefined;
  const inSample = new Set(meta.sample.chapters);
  const chapter = (name) => ({ title: chapterTitle(join(SOURCE, "content", `${name}.md`)), inSample: inSample.has(name) });
  let number = 0;
  const facts = {
    title: meta.title,
    subtitle: meta.subtitle,
    author: meta.author,
    year: meta.year,
    pages: pageCount(fullBook, previous?.pages),
    samplePages: pageCount(SAMPLE, previous?.samplePages),
    samplePdfBytes: statSync(SAMPLE).size,
    front: meta.front.map(chapter),
    parts: meta.parts.map((part) => ({
      title: part.title,
      chapters: part.chapters.map((name) => ({ number: ++number, ...chapter(name) }))
    })),
    back: meta.back.map(chapter),
    examples: projects
  };
  writeFileSync(factsFile, JSON.stringify(facts, null, 2) + "\n");

  console.log(
    `Synced "${facts.title}": the free sample (${facts.samplePages} of ${facts.pages} pages, ` +
      `${(facts.samplePdfBytes / 1024 / 1024).toFixed(1)} MB), ${number} chapters, ` +
      `${projects.map((p) => `${p.samples.length} samples for the ${p.machine}`).join(", ")}.`
  );
}

main().catch((error) => {
  console.error(`sync-z80-book: ${error.message}`);
  process.exit(1);
});
