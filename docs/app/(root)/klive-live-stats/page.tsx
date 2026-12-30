/**
 * /klive-live-stats/: the author's statistics page (dev/plans/GOATCOUNTER_STATS_PLAN.md §4). It is
 * linked from nowhere, kept out of search engines and Pagefind, and it does not count itself.
 *
 * This server part only gathers what the counters are called on the site (the languages, the
 * Amazon stores) and hands them to the client dashboard, which reads the counts from GoatCounter.
 * The page is English only: it is the author's page, so its texts are not in the landing catalog.
 */
import { DEFAULT_LOCALE, LOCALE_NAMES, LOCALES } from "../../../i18n/locales.mjs";
import { AMAZON_STORES } from "../../../landing/book";
import { Z80_EDITIONS } from "../../../landing/z80-book";
import { EVENTS, amazonEvent, z80AmazonEvent } from "../../../landing/analytics";
import StatsDashboard, { type StatGroup } from "../../../landing/StatsDashboard";
import "../../../landing/stats.css";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export const metadata = {
  title: "Klive live stats",
  robots: { index: false, follow: false },
  icons: { icon: `${basePath}/images/klive-logo.svg` }
};

/** A language's landing or book path, as GoatCounter records it */
function langPath(lang: string, page: string): string {
  return lang === DEFAULT_LOCALE ? `/${page}` : `/${lang}/${page}`;
}

function languageName(lang: string): string {
  return (LOCALE_NAMES as Record<string, string>)[lang] ?? lang;
}

export default function KliveLiveStats() {
  const regions = new Intl.DisplayNames(["en"], { type: "region" });
  // --- "Next book" is "Unraveling the ZX Spectrum Next", "Next book 2" its Volume 2, "Z80 book" is
  // --- "Unraveling the Z80 CPU Programming": a counter of a book always names it. The Next book's event
  // --- names predate the other books and stay.
  const groups: StatGroup[] = [
    {
      title: "Landing page hits",
      chartTitle: "By language",
      items: LOCALES.map((lang: string) => ({ label: languageName(lang), path: langPath(lang, "") }))
    },
    {
      title: "Next book page views",
      chartTitle: "By language",
      items: LOCALES.map((lang: string) => ({ label: languageName(lang), path: langPath(lang, "unraveling-book/") }))
    },
    {
      title: "Z80 book page views",
      chartTitle: "By language",
      items: LOCALES.map((lang: string) => ({ label: languageName(lang), path: langPath(lang, "unraveling-z80/") }))
    },
    {
      title: "Next book 2 page views",
      chartTitle: "By language",
      items: LOCALES.map((lang: string) => ({ label: languageName(lang), path: langPath(lang, "unraveling-book-2/") }))
    },
    {
      title: "GitHub link",
      chartTitle: "From which page",
      items: [
        { label: "Landing page", path: EVENTS.githubLanding },
        { label: "Next book page", path: EVENTS.githubBook },
        { label: "Z80 book page", path: EVENTS.githubZ80Book },
        { label: "Next book 2 page", path: EVENTS.githubNextBook2 }
      ]
    },
    {
      title: "About the Next book",
      chartTitle: "Which link on the book card",
      items: [
        { label: "About the book", path: EVENTS.aboutBook },
        { label: "Cover", path: EVENTS.aboutBookCover },
        { label: "Title", path: EVENTS.aboutBookTitle }
      ]
    },
    {
      title: "About the Z80 book",
      chartTitle: "Which link on the book card",
      items: [
        { label: "About the book", path: EVENTS.aboutZ80Book },
        { label: "Cover", path: EVENTS.aboutZ80BookCover },
        { label: "Title", path: EVENTS.aboutZ80BookTitle }
      ]
    },
    {
      title: "About Next book 2",
      chartTitle: "Which link on the book card",
      items: [
        { label: "About the book", path: EVENTS.aboutNextBook2 },
        { label: "Cover", path: EVENTS.aboutNextBook2Cover },
        { label: "Title", path: EVENTS.aboutNextBook2Title }
      ]
    },
    {
      title: "Next book downloads",
      items: [{ label: "Book (PDF)", path: EVENTS.bookPdf }]
    },
    {
      title: "Next book examples downloads",
      items: [{ label: "Examples (ZIP)", path: EVENTS.bookExamples }]
    },
    {
      title: "Z80 book downloads",
      items: [
        { label: "Full Hungarian book (PDF)", path: EVENTS.z80Hungarian },
        { label: "Free sample (PDF)", path: EVENTS.z80Sample },
        { label: "Examples (ZIP)", path: EVENTS.z80Examples }
      ]
    },
    {
      title: "Next book Amazon clicks",
      chartTitle: "By store",
      sorted: true,
      items: AMAZON_STORES.map((store) => ({
        label: `${regions.of(store.region) ?? store.region} (${store.host})`,
        path: amazonEvent(store.region)
      }))
    },
    ...Z80_EDITIONS.map(({ id, stores }) => ({
      title: `Z80 book Amazon clicks, ${id}`,
      chartTitle: "By store",
      sorted: true,
      items: stores.map((store) => ({
        label: `${regions.of(store.region) ?? store.region} (${store.host})`,
        path: z80AmazonEvent(id, store.region)
      }))
    }))
  ];

  return (
    <div className="lp st">
      <main id="main" className="lp-main">
        <StatsDashboard groups={groups} />
      </main>
    </div>
  );
}
