/**
 * "Unraveling the ZX Spectrum Next": the facts and files the landing page's card and the book's page
 * (/unraveling-book/) show. `docs/books/unraveling-next/book.json` is written by
 * `dev/scripts/sync-unraveling-book.cjs`; the examples zip by `dev/scripts/build-doc-assets.cjs`
 * (docs/books/unraveling-next/README.md).
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export type BookPart = { title: string; chapters: string[]; demos: string[] };

export type Book = {
  title: string;
  subtitle: string;
  author: string;
  year: number;
  pages: number;
  pdfBytes: number;
  parts: BookPart[];
};

/** The book's English page; the book itself prints this address (without the slash) */
export const BOOK_PAGE = "/unraveling-book/";

/** The book's page in a language: English's is BOOK_PAGE, the others are under /<lang>/ */
export function bookHref(lang: string): string {
  return lang === "en" ? BOOK_PAGE : `/${lang}${BOOK_PAGE}`;
}

export const BOOK_PDF = `${basePath}/books/unraveling-the-zx-spectrum-next.pdf`;
export const BOOK_EXAMPLES = `${basePath}/books/unraveling-the-zx-spectrum-next-examples.zip`;

/** The printed book's Amazon code (ASIN), the same in every store */
export const BOOK_ASIN = "B0HSP7CN1X";

/**
 * The Amazon stores that sell the printed book, each checked by hand (2026-12-05): IN, AE, SA, EG,
 * TR, AU and SG do not list it. `region` names the store in the reader's language
 * (Intl.DisplayNames), so the list needs no translations. The `primary` stores get buttons of their
 * own, the rest share a "More stores" menu (sorted by country name in the page's language).
 */
export type AmazonStore = { region: string; host: string; primary?: boolean };

export const AMAZON_STORES: AmazonStore[] = [
  { region: "GB", host: "amazon.co.uk", primary: true },
  { region: "DE", host: "amazon.de", primary: true },
  { region: "ES", host: "amazon.es", primary: true },
  { region: "US", host: "amazon.com", primary: true },
  { region: "BR", host: "amazon.com.br" },
  { region: "FR", host: "amazon.fr" },
  { region: "IT", host: "amazon.it" },
  { region: "NL", host: "amazon.nl" },
  { region: "BE", host: "amazon.com.be" },
  { region: "IE", host: "amazon.ie" },
  { region: "PL", host: "amazon.pl" },
  { region: "SE", host: "amazon.se" },
  { region: "CA", host: "amazon.ca" },
  { region: "MX", host: "amazon.com.mx" },
  { region: "JP", host: "amazon.co.jp" }
];

/** A book's product page in a store */
export function amazonHref(store: AmazonStore, asin: string): string {
  return `https://www.${store.host}/dp/${asin}`;
}

/** The cover at a width the sync script made (240, 720 or 1500) */
export function bookCover(width: 240 | 720 | 1500): string {
  return `${basePath}/images/books/unraveling-next/cover-${width}.webp`;
}

/** The cover's proportions (1800 x 2700) */
export const COVER_RATIO = { width: 2, height: 3 };

export function readBook(): Book {
  return JSON.parse(readFileSync(join(process.cwd(), "books", "unraveling-next", "book.json"), "utf8")) as Book;
}

/** The examples zip's size in bytes; the docs build makes it before Next runs (doc:assets) */
export function examplesBytes(): number | undefined {
  const file = join(process.cwd(), "public", "books", "unraveling-the-zx-spectrum-next-examples.zip");
  return existsSync(file) ? statSync(file).size : undefined;
}

/** The number of demos in the examples program */
export function demoCount(book: Book): number {
  return book.parts.reduce((n, p) => n + p.demos.length, 0);
}
