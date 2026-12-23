/**
 * /unraveling-z80/: the English page of the Z80 book, the address the book prints. The other languages'
 * pages render the same component under `app/[lang]/unraveling-z80`.
 */
import Z80BookPage, { z80BookMetadata } from "../../../landing/Z80BookPage";
import "../../../landing/book.css";

export const metadata = z80BookMetadata("en");

export default function UnravelingZ80() {
  return <Z80BookPage lang="en" />;
}
