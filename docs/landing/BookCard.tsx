/**
 * The book's card in the landing page's first screen, under Klive's own Download: the cover (a link
 * to the book's page) and one line about the book. It has no downloads of its own: the free PDF, the
 * examples and the Amazon stores are all on the book's page.
 * The book is English in every language; its title is never translated, and it is the card's heading
 * alone, so the heading is one line in every language ("free" is in the sentence under it). The
 * heading links to the book's page, and so does "About the book", on a line of its own under the
 * sentence, so the sentence stays within two lines in every language (`book.text`, about 60 characters). The cover and "About the
 * book" lead to the book's page in the card's language.
 */
import Link from "next/link";
import { bookHref, COVER_RATIO, bookCover, demoCount, readBook } from "./book";
import { landingTranslator } from "./i18n";
import { EVENTS, countClick } from "./analytics";

export default function BookCard({ lang }: Readonly<{ lang: string }>) {
  const t = landingTranslator(lang);
  const book = readBook();
  return (
    <aside className="lp-book-card" aria-labelledby="lp-book-card-title">
      <Link
        className="lp-book-cover"
        href={bookHref(lang)}
        aria-label={t("book.about")}
        {...countClick(EVENTS.aboutBookCover, "Book card: cover")}
      >
        <img src={bookCover(240)} alt="" width={COVER_RATIO.width * 120} height={COVER_RATIO.height * 120} decoding="async" />
      </Link>
      <div>
        {/* --- The heading is the link to the book's page, as a feature's heading is (no "About the book") */}
        <b id="lp-book-card-title" lang="en">
          <Link href={bookHref(lang)} {...countClick(EVENTS.aboutBookTitle, "Book card: title")}>
            {book.title}
          </Link>
        </b>
        <p>{t("book.text", { pages: String(book.pages), demos: String(demoCount(book)) })}</p>
        {/* --- Its own line, so the sentence above keeps to two lines in every language */}
        <p className="lp-book-about">
          <Link href={bookHref(lang)} {...countClick(EVENTS.aboutBook, "Book card: About the book")}>
            {t("book.about")}
          </Link>
        </p>
      </div>
    </aside>
  );
}
