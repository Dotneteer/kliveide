/**
 * The page that announces "Unraveling the ZX Spectrum Next, Volume 2" in every language of the site:
 * /unraveling-book-2/ in English and /<lang>/unraveling-book-2/ in the others. It is the first screen of
 * the other books' pages (BookPage.tsx) and nothing else: the cover, the title, the subtitle, when
 * the book comes, how it will be available (a free PDF, a colour print on Amazon), when its
 * planned table of contents is shown here, and a link to Volume 1.
 * The author publishes no other fact about it yet, so none is added here.
 *
 * The title and the subtitle are English everywhere (docs/books/unraveling-next-2/book.json); the rest
 * is the landing catalog's `book.next2Coming` and `next2Page.*`.
 */
import Link from "next/link";
import { LOCALES } from "../i18n/locales.mjs";
import { COVER_RATIO, bookHref, readBook } from "./book";
import { nextBook2Cover, nextBook2FullTitle, nextBook2Href, readNextBook2 } from "./next-book-2";
import { rich } from "./book-parts";
import ImageViewer from "./ImageViewer";
import GoatCounter from "./GoatCounter";
import { EVENTS } from "./analytics";
import { SiteFooter, SiteHeader } from "./SiteChrome";
import { landingTranslator } from "./i18n";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export default function NextBook2Page({ lang }: Readonly<{ lang: string }>) {
  const t = landingTranslator(lang);
  const book = readNextBook2();
  const fullTitle = nextBook2FullTitle(book);
  const volume1 = (
    <Link href={bookHref(lang)} lang="en">
      {readBook().subtitle}
    </Link>
  );
  return (
    <div className="lp bk-announced">
      <SiteHeader lang={lang} pageHref={nextBook2Href} githubEvent={EVENTS.githubNextBook2} />

      <main id="main" className="lp-main">
        <section className="bk-hero">
          <a
            className="bk-cover"
            href={nextBook2Cover(1500)}
            data-viewer="book"
            data-caption={fullTitle}
            aria-label={t("viewer.open", { title: fullTitle })}
          >
            <img src={nextBook2Cover(720)} alt="" width={COVER_RATIO.width * 360} height={COVER_RATIO.height * 360} decoding="async" />
          </a>
          <div>
            <h1 lang="en">{book.title}</h1>
            <p className="bk-subtitle" lang="en">
              {book.subtitle}
            </p>
            <p className="bk-coming">{t("book.next2Coming")}</p>
            <p className="bk-plan">{t("next2Page.plan")}</p>
            <p className="bk-plan">{t("next2Page.toc")}</p>
            <p className="bk-plan">{rich(t("next2Page.volume1"), { book: volume1 })}</p>
          </div>
        </section>
      </main>

      <SiteFooter lang={lang} />

      <GoatCounter />
      <ImageViewer label={t("viewer.label")} closeLabel={t("viewer.close")} countLabel={t("viewer.count")} />
    </div>
  );
}

/** The page's metadata in a language, with the other languages as alternates */
export function nextBook2Metadata(lang: string) {
  const t = landingTranslator(lang);
  const fullTitle = nextBook2FullTitle(readNextBook2());
  const description = t("next2Page.meta.description", { book: fullTitle });
  const languages = Object.fromEntries(LOCALES.map((id: string) => [id, `${basePath}${nextBook2Href(id)}`]));
  return {
    // --- Without it the build writes the Open Graph image's address with http://localhost:3000
    metadataBase: new URL("https://kliveide.net"),
    title: `${fullTitle} | Klive IDE`,
    description,
    alternates: {
      canonical: `${basePath}${nextBook2Href(lang)}`,
      languages: { ...languages, "x-default": `${basePath}${nextBook2Href("en")}` }
    },
    openGraph: { title: fullTitle, description, images: [nextBook2Cover(720)], locale: lang },
    icons: { icon: `${basePath}/images/klive-logo.svg` }
  };
}
