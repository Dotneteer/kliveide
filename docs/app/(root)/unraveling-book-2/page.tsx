/**
 * /unraveling-book-2/: the English page that announces the second Next book. The other languages' pages
 * render the same component under `app/[lang]/unraveling-book-2`.
 */
import NextBook2Page, { nextBook2Metadata } from "../../../landing/NextBook2Page";
import "../../../landing/book.css";

export const metadata = nextBook2Metadata("en");

export default function UnravelingBook2() {
  return <NextBook2Page lang="en" />;
}
