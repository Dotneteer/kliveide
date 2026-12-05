/**
 * The page of "Unraveling the ZX Spectrum Next", the book the landing page's card promotes, in every
 * language of the site: /unraveling-book/ in English (the address the book prints) and
 * /<lang>/unraveling-book/ in the others. It wears the landing page's header and footer
 * (SiteChrome.tsx, whose language menu stays on this page) and its sheet layout: the cover, the
 * free downloads and the Amazon stores that sell the printed book first (all within the first screen),
 * then the book in numbers, its parts and chapters, the examples and why it was
 * written.
 *
 * The page's texts are the landing catalog's `bookPage.*` (docs/i18n/landing/). The book itself is
 * English, so its title, subtitle, part and chapter titles and demo names stay English everywhere;
 * they come from docs/books/unraveling-next/book.json. The author's name is the catalog's
 * `book.author`, because languages order names differently (Hungarian: family name first).
 */
import type { ReactNode } from "react";
import { LOCALES } from "../i18n/locales.mjs";
import {
  AMAZON_STORES,
  BOOK_EXAMPLES,
  BOOK_PDF,
  COVER_RATIO,
  amazonHref,
  bookCover,
  bookHref,
  demoCount,
  examplesBytes,
  readBook,
  type AmazonStore
} from "./book";
import ImageViewer from "./ImageViewer";
import StoreMenus from "./StoreMenus";
import GoatCounter from "./GoatCounter";
import { EVENTS, amazonEvent, countClick } from "./analytics";
import { SiteFooter, SiteHeader } from "./SiteChrome";
import { landingTranslator, type Translate } from "./i18n";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const DOWNLOAD_ICON = (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path d="M12 3v12m0 0-5-5m5 5 5-5M4 19h16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const FOLDER_ICON = (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path d="M4 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
  </svg>
);

const CART_ICON = (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path d="M3 4h2l2.4 11h11L21 8H6.2M9 20h.01M18 20h.01" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const CHEVRON_ICON = (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
    <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** "6.6 MB", "75 KB", with the language's decimal mark */
function size(bytes: number | undefined, lang: string): string {
  if (bytes === undefined) return "";
  const mb = bytes >= 1024 * 1024;
  const value = mb ? bytes / 1024 / 1024 : Math.round(bytes / 1024);
  return `${new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(value)} ${mb ? "MB" : "KB"}`;
}

/** A chapter's short title: its heading before the colon */
function shortTitle(chapter: string): string {
  return chapter.split(": ")[0];
}

/** A catalog text with some placeholders replaced by elements (a file name in the mono face, ...) */
function rich(text: string, parts: Record<string, ReactNode>): ReactNode[] {
  return text.split(/(\{\w+\})/).map((piece, i) => {
    const name = /^\{(\w+)\}$/.exec(piece)?.[1];
    return name && name in parts ? <span key={i}>{parts[name]}</span> : piece;
  });
}

function Downloads({ t, pdf, zip }: Readonly<{ t: Translate; pdf: string; zip: string }>) {
  return (
    <div className="lp-actions">
      <a className="lp-button lp-button-primary" href={BOOK_PDF} download {...countClick(EVENTS.bookPdf, "Book PDF")}>
        {DOWNLOAD_ICON}
        {t("bookPage.downloadBook")} <span className="bk-size">PDF, {pdf}</span>
      </a>
      <a className="lp-button" href={BOOK_EXAMPLES} download {...countClick(EVENTS.bookExamples, "Book examples ZIP")}>
        {FOLDER_ICON}
        {t("bookPage.downloadExamples")} <span className="bk-size">ZIP, {zip}</span>
      </a>
    </div>
  );
}

/**
 * The Amazon stores that sell the printed book: the primary ones as buttons, the rest in a native
 * disclosure menu (it works without script, like the header's menu; StoreMenus places and closes
 * it). Every link opens a new tab. A
 * button shows the store's address, which needs no translation; its tooltip and the menu name the
 * country in the page's language.
 */
function AmazonStores({ t, lang, idPrefix }: Readonly<{ t: Translate; lang: string; idPrefix: string }>) {
  const regions = new Intl.DisplayNames([lang], { type: "region" });
  const newTab = <span className="lp-sr-only"> {t("bookPage.buy.newTab")}</span>;
  const link = (store: AmazonStore, className?: string, children?: ReactNode) => (
    <a
      key={store.host}
      className={className}
      href={amazonHref(store)}
      target="_blank"
      rel="noopener noreferrer"
      title={regions.of(store.region)}
      {...countClick(amazonEvent(store.region), `Amazon: ${store.host}`)}
    >
      {children ?? store.host}
      {newTab}
    </a>
  );
  const others = AMAZON_STORES.filter((s) => !s.primary)
    .map((store) => ({ store, name: regions.of(store.region) ?? store.region }))
    .sort((a, b) => a.name.localeCompare(b.name, lang));
  return (
    <div className="bk-buy" role="group" aria-labelledby={`${idPrefix}-buy`}>
      <p id={`${idPrefix}-buy`} className="bk-buy-title">
        {CART_ICON}
        {t("bookPage.buy.title")}
      </p>
      <div className="bk-buy-stores">
        {AMAZON_STORES.filter((s) => s.primary).map((store) => link(store, "lp-button bk-store"))}
        <details className="bk-more">
          <summary className="lp-button bk-store">
            {t("bookPage.buy.more")}
            {CHEVRON_ICON}
          </summary>
          <div className="bk-more-list">
            {others.map(({ store, name }) =>
              link(
                store,
                undefined,
                <>
                  <span>{name}</span>
                  <small>{store.host}</small>
                </>
              )
            )}
          </div>
        </details>
      </div>
    </div>
  );
}

export default function BookPage({ lang }: Readonly<{ lang: string }>) {
  const t = landingTranslator(lang);
  const book = readBook();
  const pdf = size(book.pdfBytes, lang);
  const zip = size(examplesBytes(), lang);
  const chapters = book.parts.reduce((n, p) => n + p.chapters.length, 0);
  const demos = demoCount(book);
  const mono = (text: string) => <span className="lp-mono">{text}</span>;
  return (
    <div className="lp">
      <SiteHeader lang={lang} pageHref={bookHref} githubEvent={EVENTS.githubBook} />

      <main id="main" className="lp-main">
        <section className="bk-hero">
          <a
            className="bk-cover"
            href={bookCover(1500)}
            data-viewer="book"
            data-caption={book.title}
            aria-label={t("viewer.open", { title: book.title })}
          >
            <img src={bookCover(720)} alt="" width={COVER_RATIO.width * 360} height={COVER_RATIO.height * 360} decoding="async" />
          </a>
          <div>
            <h1 lang="en">{book.title}</h1>
            <p className="bk-subtitle" lang="en">
              {book.subtitle}
            </p>
            <p className="bk-by">{t("bookPage.by", { author: t("book.author") })}</p>
            <p className="lp-lead">{t("bookPage.lead")}</p>
            <Downloads t={t} pdf={pdf} zip={zip} />
            <p className="lp-fine">
              {lang !== "en" && <>{t("bookPage.inEnglish")} </>}
              {rich(t("bookPage.free"), { folder: mono("examples"), run: <b>Run</b> })}
            </p>
            <AmazonStores t={t} lang={lang} idPrefix="bk-hero" />
          </div>
        </section>

        <section className="bk-facts" aria-label={t("bookPage.facts.label")}>
          <div>
            <b>{book.pages}</b>
            <span>{t("bookPage.facts.pages")}</span>
          </div>
          <div>
            <b>{t("bookPage.facts.parts", { count: String(book.parts.length) })}</b>
            <span>{t("bookPage.facts.chapters", { count: String(chapters) })}</span>
          </div>
          <div>
            <b>{t("bookPage.facts.demos", { count: String(demos) })}</b>
            <span>{rich(t("bookPage.facts.program"), { nex: mono(".nex") })}</span>
          </div>
          <div>
            <b>Klive IDE</b>
            <span>{t("bookPage.facts.project")}</span>
          </div>
        </section>

        <section className="lp-sec lp-band" aria-labelledby="bk-inside">
          <h2 id="bk-inside">{t("bookPage.inside.title")}</h2>
          <div className="bk-parts">
            {book.parts.map((part, i) => (
              <div key={part.title}>
                <h3 lang="en">
                  <span className={`lp-square lp-square-${i + 1}`} aria-hidden="true" />
                  {part.title}
                </h3>
                <p className="bk-part-count">
                  {t("bookPage.inside.part", { n: String(i + 1), count: String(part.chapters.length) })}
                </p>
                <ol lang="en">
                  {part.chapters.map((c) => (
                    <li key={c} title={c}>
                      {shortTitle(c)}
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </section>

        <section className="lp-sec bk-two">
          <div>
            <h2>{t("bookPage.examples.title")}</h2>
            <p>{rich(t("bookPage.examples.text"), { file: mono("book-demos.nex") })}</p>
            <ol className="bk-steps">
              <li>{t("bookPage.examples.step1")}</li>
              <li>{rich(t("bookPage.examples.step2"), { folder: mono("examples") })}</li>
              <li>{rich(t("bookPage.examples.step3"), { run: <b>Run</b> })}</li>
            </ol>
            <p>{rich(t("bookPage.examples.realNext"), { file: mono("book-demos.nex") })}</p>
            <Downloads t={t} pdf={pdf} zip={zip} />
          </div>
          <div>
            <h2>{t("bookPage.facts.demos", { count: String(demos) })}</h2>
            <ul className="bk-demos" lang="en">
              {book.parts.map((part) => (
                <li key={part.title}>
                  <b>{part.title}</b>
                  <span>{part.demos.join(", ")}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="lp-sec lp-band">
          <h2>{t("bookPage.why.title")}</h2>
          <p className="bk-why">{t("bookPage.why.text", { author: t("book.author") })}</p>
        </section>

        <section className="lp-end">
          <div>
            <h2>{t("bookPage.end.title")}</h2>
            <p>{t("bookPage.end.text")}</p>
          </div>
          <div className="bk-end-actions">
            <Downloads t={t} pdf={pdf} zip={zip} />
            <AmazonStores t={t} lang={lang} idPrefix="bk-end" />
          </div>
        </section>
      </main>

      <SiteFooter lang={lang} />

      <StoreMenus />
      <GoatCounter />
      <ImageViewer label={t("viewer.label")} closeLabel={t("viewer.close")} countLabel={t("viewer.count")} />
    </div>
  );
}

/** The book page's metadata in a language, with the other languages as alternates */
export function bookMetadata(lang: string) {
  const t = landingTranslator(lang);
  const book = readBook();
  const description = t("bookPage.meta.description", { pages: String(book.pages), author: t("book.author") });
  const languages = Object.fromEntries(LOCALES.map((id: string) => [id, `${basePath}${bookHref(id)}`]));
  return {
    title: `${book.title} | Klive IDE`,
    description,
    alternates: {
      canonical: `${basePath}${bookHref(lang)}`,
      languages: { ...languages, "x-default": `${basePath}${bookHref("en")}` }
    },
    openGraph: { title: book.title, description, images: [bookCover(720)], locale: lang },
    icons: { icon: `${basePath}/images/klive-logo.svg` }
  };
}
