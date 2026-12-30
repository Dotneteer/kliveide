/**
 * "Unraveling the ZX Spectrum Next, Volume 2", announced before it is published: the facts and the
 * cover that the landing page's card and the book's page (/unraveling-book-2/) show. Both are kept by
 * hand in `docs/books/unraveling-next-2/`, apart from Volume 1's synced files (its README.md says
 * what to replace when the book is published).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export type NextBook2 = { title: string; subtitle: string };

/** The book's English page */
export const NEXT_BOOK_2_PAGE = "/unraveling-book-2/";

/** The book's page in a language: English's is NEXT_BOOK_2_PAGE, the others are under /<lang>/ */
export function nextBook2Href(lang: string): string {
  return lang === "en" ? NEXT_BOOK_2_PAGE : `/${lang}${NEXT_BOOK_2_PAGE}`;
}

/** The cover at one of its widths (`writeCovers` in dev/scripts/book-sync.cjs) */
export function nextBook2Cover(width: 240 | 720 | 1500): string {
  return `${basePath}/images/books/unraveling-next-2/cover-${width}.webp`;
}

export function readNextBook2(): NextBook2 {
  return JSON.parse(readFileSync(join(process.cwd(), "books", "unraveling-next-2", "book.json"), "utf8")) as NextBook2;
}

/** Title and subtitle in one line. The title alone is Volume 1's too, so it does not name this book. */
export function nextBook2FullTitle(book: NextBook2): string {
  return `${book.title}, ${book.subtitle}`;
}
