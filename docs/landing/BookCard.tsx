/**
 * The books' card in the landing page's first screen, under Klive's own Download: the author's
 * books, one row each: the cover, the title, one line about the book and "About the book". The two
 * published books come first, then the announced one (Volume 2 of the Next book). The card has no
 * downloads of its own: the PDFs, the examples and the Amazon stores are on the books' pages, and
 * every link leads there, in the card's language.
 * The books are English in every language; their titles are never translated, and a title is its row's
 * heading alone, so it wraps the same in every language (what is free is in the sentence under it).
 * "About the book" is on a line of its own, so the sentence stays within two lines in every language
 * (`book.text`, `book.z80Text`, about 60 characters).
 * Both Next books have the same title, so the announced book's row has its subtitle, in English, in
 * the sentence's place, and says when the book comes before "About the book": it has nothing to
 * download or buy, and the row must not look as if it had.
 */
import Link from "next/link";
import { bookHref, COVER_RATIO, bookCover, demoCount, readBook } from "./book";
import { nextBook2Cover, nextBook2FullTitle, nextBook2Href, readNextBook2 } from "./next-book-2";
import { readZ80Book, z80BookHref, z80Cover } from "./z80-book";
import { landingTranslator } from "./i18n";
import { EVENTS, countClick } from "./analytics";

type Row = {
  title: string;
  href: string;
  cover: string;
  /** The sentence about a published book; an announced book has `subtitle` and `coming` instead */
  text?: string;
  /** The book's English subtitle */
  subtitle?: string;
  /** When the announced book comes */
  coming?: string;
  /** The book's name for screen readers, where the title alone does not tell it from another book */
  fullTitle?: string;
  /** The click events of the row's three links; `name` is the row's in the statistics' titles */
  name: string;
  events: { cover: string; title: string; about: string };
};

export default function BookCard({ lang }: Readonly<{ lang: string }>) {
  const t = landingTranslator(lang);
  const nextBook = readBook();
  const z80Book = readZ80Book();
  const nextBook2 = readNextBook2();
  const rows: Row[] = [
    {
      title: nextBook.title,
      href: bookHref(lang),
      cover: bookCover(240),
      text: t("book.text", { pages: String(nextBook.pages), demos: String(demoCount(nextBook)) }),
      name: "Book card",
      events: { cover: EVENTS.aboutBookCover, title: EVENTS.aboutBookTitle, about: EVENTS.aboutBook }
    },
    {
      title: z80Book.title,
      href: z80BookHref(lang),
      cover: z80Cover(240),
      text: t("book.z80Text", { pages: String(z80Book.samplePages) }),
      name: "Z80 book card",
      events: { cover: EVENTS.aboutZ80BookCover, title: EVENTS.aboutZ80BookTitle, about: EVENTS.aboutZ80Book }
    },
    {
      title: nextBook2.title,
      fullTitle: nextBook2FullTitle(nextBook2),
      href: nextBook2Href(lang),
      cover: nextBook2Cover(240),
      subtitle: nextBook2.subtitle,
      coming: t("book.next2Coming"),
      name: "Next book 2 card",
      events: { cover: EVENTS.aboutNextBook2Cover, title: EVENTS.aboutNextBook2Title, about: EVENTS.aboutNextBook2 }
    }
  ];
  return (
    <aside className="lp-book-card" aria-label={t("book.cardLabel", { author: t("book.author") })}>
      {rows.map((row) => (
        <div key={row.href} className="lp-book">
          <Link
            className="lp-book-cover"
            href={row.href}
            aria-label={`${t("book.about")}: ${row.fullTitle ?? row.title}`}
            {...countClick(row.events.cover, `${row.name}: cover`)}
          >
            <img src={row.cover} alt="" width={COVER_RATIO.width * 120} height={COVER_RATIO.height * 120} decoding="async" />
          </Link>
          <div>
            <b lang="en">
              <Link href={row.href} {...countClick(row.events.title, `${row.name}: title`)}>
                {row.title}
              </Link>
            </b>
            {row.text && <p>{row.text}</p>}
            {row.subtitle && <p lang="en">{row.subtitle}</p>}
            <p className="lp-book-about">
              {row.coming && <span className="lp-book-coming">{row.coming}</span>}
              <Link href={row.href} {...countClick(row.events.about, `${row.name}: About the book`)}>
                {t("book.about")}
              </Link>
            </p>
          </div>
        </div>
      ))}
    </aside>
  );
}
