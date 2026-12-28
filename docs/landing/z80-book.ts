/**
 * "Unraveling the Z80 CPU Programming": the facts and files the landing page's card and the book's
 * page (/unraveling-z80/) show. `docs/books/unraveling-z80/book.json`, the cover and the page
 * pictures are written by `dev/scripts/sync-z80-book.cjs`; the examples zip by
 * `dev/scripts/build-doc-assets.cjs` (docs/books/unraveling-z80/README.md).
 *
 * The English book is sold on Amazon: only its sample is on the site. The full Hungarian book is a free
 * PDF, offered on the Hungarian page only.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { AmazonStore } from "./book";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export type Z80Chapter = { number: number; title: string; inSample: boolean };
export type Z80Samples = { folder: string; machine: string; samples: { chapter: number; title: string }[] };

export type Z80Book = {
  title: string;
  subtitle: string;
  author: string;
  year: number;
  pages: number;
  samplePages: number;
  samplePdfBytes: number;
  parts: { title: string; chapters: Z80Chapter[] }[];
  examples: Z80Samples[];
};

/** The book's English page; the book itself prints this address (without the slash) */
export const Z80_BOOK_PAGE = "/unraveling-z80/";

/** The book's page in a language: English's is Z80_BOOK_PAGE, the others are under /<lang>/ */
export function z80BookHref(lang: string): string {
  return lang === "en" ? Z80_BOOK_PAGE : `/${lang}${Z80_BOOK_PAGE}`;
}

export const Z80_SAMPLE = `${basePath}/books/unraveling-the-z80-cpu-programming-sample.pdf`;
export const Z80_EXAMPLES = `${basePath}/books/unraveling-the-z80-cpu-programming-examples.zip`;

/** The full Hungarian book, copied here by the book repository's own workflow, not by the sync script */
export const Z80_HUNGARIAN = `${basePath}/books/unraveling-the-z80-cpu-programming-hu.pdf`;

/** The Hungarian PDF's page count; `pages` in book.json is the English edition's. Update it with the PDF. */
export const Z80_HUNGARIAN_PAGES = 313;

/** One edition of the book on Amazon: its code (ASIN), the same in every store, and its stores */
export type Z80Edition = { id: "paperback" | "kindle"; asin: string; stores: AmazonStore[] };

const PRIMARY_STORES: AmazonStore[] = [
  { region: "GB", host: "amazon.co.uk", primary: true },
  { region: "DE", host: "amazon.de", primary: true },
  { region: "ES", host: "amazon.es", primary: true },
  { region: "US", host: "amazon.com", primary: true }
];

/** The other stores that list both editions */
const SHARED_STORES: AmazonStore[] = [
  { region: "FR", host: "amazon.fr" },
  { region: "IT", host: "amazon.it" },
  { region: "NL", host: "amazon.nl" },
  { region: "CA", host: "amazon.ca" },
  { region: "JP", host: "amazon.co.jp" },
  { region: "AU", host: "amazon.com.au" }
];

/**
 * The book's editions, in the page's order, with the stores that list each one, all checked
 * (2026-12-24). The lists differ, and from the Next book's (AMAZON_STORES in book.ts) too. SG, AE, SA,
 * EG, TR and ZA list neither edition.
 */
export const Z80_EDITIONS: Z80Edition[] = [
  {
    id: "paperback",
    asin: "B0HXL1NCY1",
    stores: [
      ...PRIMARY_STORES,
      ...SHARED_STORES,
      { region: "BE", host: "amazon.com.be" },
      { region: "IE", host: "amazon.ie" },
      { region: "PL", host: "amazon.pl" },
      { region: "SE", host: "amazon.se" }
    ]
  },
  {
    id: "kindle",
    asin: "B0HXKXM9TR",
    stores: [
      ...PRIMARY_STORES,
      ...SHARED_STORES,
      { region: "BR", host: "amazon.com.br" },
      { region: "MX", host: "amazon.com.mx" },
      { region: "IN", host: "amazon.in" }
    ]
  }
];

/** The cover at a width the sync script made (240, 720 or 1500) */
export function z80Cover(width: 240 | 720 | 1500): string {
  return `${basePath}/images/books/unraveling-z80/cover-${width}.webp`;
}

/**
 * The figures whose pages the book's page shows; the sync script makes the pictures (its
 * SHOWN_FIGURES), and each has a caption, `z80Page.look.<id>`, in the landing catalog.
 */
export const Z80_SHOWN_PAGES = ["2-1", "5-1", "5-4", "13-5"].map((id) => ({
  id,
  chapter: id.split("-")[0],
  src: `${basePath}/images/books/unraveling-z80/page-${id}.webp`
}));

/** A page picture's size, as the sync script makes it (6" x 9") */
export const Z80_PAGE_SIZE = { width: 1100, height: 1650 };

export function readZ80Book(): Z80Book {
  return JSON.parse(readFileSync(join(process.cwd(), "books", "unraveling-z80", "book.json"), "utf8")) as Z80Book;
}

function downloadBytes(name: string): number | undefined {
  const file = join(process.cwd(), "public", "books", name);
  return existsSync(file) ? statSync(file).size : undefined;
}

/** The examples zip's size in bytes; the docs build makes it before Next runs (doc:assets) */
export function z80ExamplesBytes(): number | undefined {
  return downloadBytes("unraveling-the-z80-cpu-programming-examples.zip");
}

/** The full Hungarian PDF's size in bytes */
export function z80HungarianBytes(): number | undefined {
  return downloadBytes("unraveling-the-z80-cpu-programming-hu.pdf");
}
