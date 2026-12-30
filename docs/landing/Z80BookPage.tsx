/**
 * The page of "Unraveling the Z80 CPU Programming" in every language of the site: /unraveling-z80/ in
 * English (the address the book prints) and /<lang>/unraveling-z80/ in the others. It is the Next
 * book's page (BookPage.tsx) for a book that is sold: only a sample is free, so the sample is the main
 * download, and the chapters in it are marked. The Hungarian page is the exception: the full Hungarian
 * book is a free PDF, so it is the main download there, and the sample and the stores are named English.
 *
 * The full book is on Amazon as a paperback and as a Kindle ebook. Each has its own ASIN and its own
 * stores (Z80_EDITIONS), so each has its own row of store buttons.
 *
 * The page's texts are the landing catalog's `z80Page.*`, and `bookPage.*` where both pages say the
 * same. The book's own words (title, subtitle, part, chapter and sample titles) stay English and come
 * from docs/books/unraveling-z80/book.json.
 */
import Link from "next/link";
import { LOCALES } from "../i18n/locales.mjs";
import { COVER_RATIO, bookCover, bookHref, demoCount, readBook } from "./book";
import {
  Z80_EDITIONS,
  Z80_EXAMPLES,
  Z80_HUNGARIAN,
  Z80_HUNGARIAN_PAGES,
  Z80_PAGE_SIZE,
  Z80_SAMPLE,
  Z80_SHOWN_PAGES,
  readZ80Book,
  z80BookHref,
  z80Cover,
  z80ExamplesBytes,
  z80HungarianBytes
} from "./z80-book";
import { DownloadLinks, rich, size } from "./book-parts";
import AmazonStores from "./AmazonStores";
import ImageViewer from "./ImageViewer";
import PromotionNotice from "./PromotionNotice";
import { Z80_KINDLE_FREE } from "./promotion";
import StoreMenus from "./StoreMenus";
import GoatCounter from "./GoatCounter";
import { EVENTS, z80AmazonEvent } from "./analytics";
import { SiteFooter, SiteHeader } from "./SiteChrome";
import { landingTranslator } from "./i18n";
import { SITE_URL } from "./site-info";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** The chapters whose samples the page names; the examples have more than fit a list */
const LISTED_CHAPTERS = [12, 14, 16, 18, 20, 22];

/** The page count shown in a language: the Hungarian page is about the Hungarian PDF */
const shownPages = (lang: string, english: number) => String(lang === "hu" ? Z80_HUNGARIAN_PAGES : english);

/** The rows of "Where to start" */
const STARTS = ["new", "gates", "asm"] as const;

export default function Z80BookPage({ lang }: Readonly<{ lang: string }>) {
  const t = landingTranslator(lang);
  const hungarian = lang === "hu";
  const book = readZ80Book();
  const nextBook = readBook();
  const author = t("book.author");
  const chapters = book.parts.flatMap((p) => p.chapters);
  const [spectrum, southernCross] = book.examples;
  const samples = book.examples.reduce((n, e) => n + e.samples.length, 0);
  const inSample = new Intl.ListFormat(lang).format(chapters.filter((c) => c.inSample).map((c) => String(c.number)));
  const mono = (text: string) => <span className="lp-mono">{text}</span>;
  const samplePdf = {
    href: Z80_SAMPLE,
    label: t("z80Page.downloadSample"),
    size: `PDF, ${size(book.samplePdfBytes, lang)}`,
    event: EVENTS.z80Sample,
    title: "Z80 book sample PDF"
  };
  const examplesZip = {
    href: Z80_EXAMPLES,
    label: t("bookPage.downloadExamples"),
    size: `ZIP, ${size(z80ExamplesBytes(), lang)}`,
    event: EVENTS.z80Examples,
    title: "Z80 book examples ZIP"
  };
  const downloads = hungarian
    ? {
        main: {
          href: Z80_HUNGARIAN,
          label: t("z80Page.hungarian.download"),
          size: `PDF, ${size(z80HungarianBytes(), lang)}`,
          event: EVENTS.z80Hungarian,
          title: "Z80 book Hungarian PDF"
        },
        sample: samplePdf,
        examples: examplesZip
      }
    : { main: samplePdf, examples: examplesZip };
  const printTitle = t(hungarian ? "z80Page.hungarian.buyPrint" : "bookPage.buy.title");
  const amazonStores = (idPrefix: string) =>
    Z80_EDITIONS.map(({ id, asin, stores }) => (
      <AmazonStores
        key={id}
        t={t}
        lang={lang}
        idPrefix={`${idPrefix}-${id}`}
        title={id === "kindle" ? t("z80Page.buy.kindle") : printTitle}
        stores={stores}
        asin={asin}
        event={(region) => z80AmazonEvent(id, region)}
        eventTitle={`Z80 book, ${id}, Amazon`}
        notice={
          id === "kindle" && <PromotionNotice promotion={Z80_KINDLE_FREE} text={t("z80Page.buy.free")} lang={lang} />
        }
      />
    ));
  return (
    <div className="lp bk-z80">
      <SiteHeader lang={lang} pageHref={z80BookHref} githubEvent={EVENTS.githubZ80Book} />

      <main id="main" className="lp-main">
        <section className="bk-hero">
          <a
            className="bk-cover"
            href={z80Cover(1500)}
            data-viewer="book"
            data-caption={book.title}
            aria-label={t("viewer.open", { title: book.title })}
          >
            <img src={z80Cover(720)} alt="" width={COVER_RATIO.width * 360} height={COVER_RATIO.height * 360} decoding="async" />
          </a>
          <div>
            <h1 lang="en">{book.title}</h1>
            <p className="bk-subtitle" lang="en">
              {book.subtitle}
            </p>
            <p className="bk-by">{t("bookPage.by", { author })}</p>
            <p className="lp-lead">{t("z80Page.lead")}</p>
            <DownloadLinks {...downloads} />
            <p className="lp-fine">
              {lang !== "en" && <>{t("z80Page.inEnglish")} </>}
              {t("z80Page.sample", { pages: String(book.samplePages), chapters: inSample })}
            </p>
            {amazonStores("bk-hero")}
          </div>
        </section>

        <section className="bk-facts" aria-label={t("bookPage.facts.label")}>
          <div>
            <b>{shownPages(lang, book.pages)}</b>
            <span>{t("z80Page.facts.pages")}</span>
          </div>
          <div>
            <b>{t("bookPage.facts.parts", { count: String(book.parts.length) })}</b>
            <span>{t("bookPage.facts.chapters", { count: String(chapters.length) })}</span>
          </div>
          <div>
            <b>{t("z80Page.facts.samples", { count: String(samples) })}</b>
            <span>{t("z80Page.facts.projects")}</span>
          </div>
          <div>
            <b>{t("z80Page.facts.machines", { count: String(book.examples.length) })}</b>
            <span>{t("z80Page.facts.machineNames", { first: spectrum.machine, second: southernCross.machine })}</span>
          </div>
        </section>

        <section className="lp-sec lp-band" aria-labelledby="bk-inside">
          <h2 id="bk-inside">{t("bookPage.inside.title")}</h2>
          <div className="bk-parts">
            {book.parts.map((part, i) => (
              <div key={part.title}>
                <h3 lang="en">
                  <span className={`lp-square lp-square-${i + 1}`} aria-hidden="true" />
                  {part.title.split(": ")[0]}
                </h3>
                <p className="bk-part-count">
                  {t("bookPage.inside.part", { n: String(i + 1), count: String(part.chapters.length) })}
                </p>
                {/* --- Numbered through the book, as the chapters are */}
                <ol start={part.chapters[0].number}>
                  {part.chapters.map((c) => (
                    <li key={c.number}>
                      <span lang="en">{c.title}</span>
                      {/* --- The space is outside the mark, which does not wrap: only the mark moves to a new line */}
                      {c.inSample && (
                        <>
                          {" "}
                          <span className="bk-in-sample">{t("z80Page.inside.free")}</span>
                        </>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </section>

        <section className="lp-sec">
          <h2>{t("z80Page.look.title")}</h2>
          <div className="bk-look">
            {Z80_SHOWN_PAGES.map(({ id, chapter, src }) => {
              const caption = t(`z80Page.look.${id}`);
              return (
                <figure key={id}>
                  <a href={src} data-viewer="pages" data-caption={caption} aria-label={t("viewer.open", { title: caption })}>
                    <img src={src} alt="" {...Z80_PAGE_SIZE} loading="lazy" decoding="async" />
                  </a>
                  <figcaption>
                    <b>{caption}</b>
                    <span>{t("z80Page.look.chapter", { n: chapter })}</span>
                  </figcaption>
                </figure>
              );
            })}
          </div>
        </section>

        <section className="lp-sec lp-band">
          <h2>{t("z80Page.start.title")}</h2>
          <table className="bk-start">
            <thead>
              <tr>
                <th scope="col">{t("z80Page.start.who")}</th>
                <th scope="col">{t("z80Page.start.where")}</th>
                <th scope="col">{t("z80Page.start.what")}</th>
              </tr>
            </thead>
            <tbody>
              {/* --- On a phone the rows stack, and each cell shows its column's heading (data-label) */}
              {STARTS.map((reader) => (
                <tr key={reader}>
                  <td data-label={t("z80Page.start.who")}>{t(`z80Page.start.${reader}.who`)}</td>
                  <td data-label={t("z80Page.start.where")}>
                    <b>{t(`z80Page.start.${reader}.where`)}</b>
                  </td>
                  <td>{t(`z80Page.start.${reader}.what`)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="lp-sec bk-two">
          <div>
            <h2>{t("bookPage.examples.title")}</h2>
            <p>
              {t("z80Page.examples.text", {
                first: spectrum.machine,
                firstCount: String(spectrum.samples.length),
                second: southernCross.machine,
                secondCount: String(southernCross.samples.length)
              })}
            </p>
            <ol className="bk-steps">
              <li>{t("bookPage.examples.step1")}</li>
              <li>
                {rich(t("z80Page.examples.step2"), { first: mono(spectrum.folder), second: mono(southernCross.folder) })}
              </li>
              <li>{rich(t("z80Page.examples.step3"), { run: <b>Run</b> })}</li>
            </ol>
            <DownloadLinks examples={examplesZip} />
          </div>
          <div>
            <h2>{t("z80Page.examples.some", { count: String(samples) })}</h2>
            <ul className="bk-demos">
              {chapters
                .filter((c) => LISTED_CHAPTERS.includes(c.number))
                .map((c) => (
                  <li key={c.number} lang="en">
                    <b>
                      {c.number} {c.title}
                    </b>
                    <span>
                      {spectrum.samples
                        .filter((s) => s.chapter === c.number)
                        .map((s) => s.title)
                        .join(", ")}
                    </span>
                  </li>
                ))}
              <li>
                <b>{t("z80Page.examples.on", { machine: southernCross.machine })}</b>
                <span lang="en">{southernCross.samples.map((s) => s.title).join(", ")}</span>
              </li>
            </ul>
          </div>
        </section>

        <section className="lp-sec lp-band bk-two">
          <div>
            <h2>{t("bookPage.why.title")}</h2>
            <p>{t("z80Page.why.text1", { author })}</p>
            <p>{t("z80Page.why.text2")}</p>
          </div>
          <div>
            <h2>{t("z80Page.other.title")}</h2>
            <div className="bk-other">
              <Link className="lp-book-cover" href={bookHref(lang)} aria-label={nextBook.title}>
                <img src={bookCover(240)} alt="" width={COVER_RATIO.width * 120} height={COVER_RATIO.height * 120} loading="lazy" decoding="async" />
              </Link>
              <div>
                <b lang="en">
                  <Link href={bookHref(lang)}>{nextBook.title}</Link>
                </b>
                <p>{t("z80Page.other.text", { pages: String(nextBook.pages), demos: String(demoCount(nextBook)) })}</p>
              </div>
            </div>
          </div>
        </section>

        <section className="lp-end">
          <div>
            <h2>{t("z80Page.end.title")}</h2>
            <p>{t("z80Page.end.text")}</p>
          </div>
          <div className="bk-end-actions">
            <DownloadLinks {...downloads} />
            {amazonStores("bk-end")}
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
export function z80BookMetadata(lang: string) {
  const t = landingTranslator(lang);
  const book = readZ80Book();
  const description = t("z80Page.meta.description", { pages: shownPages(lang, book.pages), author: t("book.author") });
  const languages = Object.fromEntries(LOCALES.map((id: string) => [id, `${basePath}${z80BookHref(id)}`]));
  return {
    metadataBase: SITE_URL,
    title: `${book.title} | Klive IDE`,
    description,
    alternates: {
      canonical: `${basePath}${z80BookHref(lang)}`,
      languages: { ...languages, "x-default": `${basePath}${z80BookHref("en")}` }
    },
    openGraph: { title: book.title, description, images: [z80Cover(720)], locale: lang },
    icons: { icon: `${basePath}/images/klive-logo.svg` }
  };
}
