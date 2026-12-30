/**
 * What the site counts with GoatCounter (dev/plans/GOATCOUNTER_STATS_PLAN.md, docs/design.md
 * "Statistics"): the names of the click events, shared by the pages that send them and the stats
 * page that reads them, and the site code that switches counting on.
 *
 * Counting is on only in a production build: `NEXT_PUBLIC_GOATCOUNTER_CODE` is set by
 * deploy-doc.yml, and a preview (`NEXT_PUBLIC_BASE_PATH` set) never counts. The event attributes
 * are rendered in every build; without the script they do nothing.
 */
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** The GoatCounter site code (`<code>.goatcounter.com`); empty where the site does not count */
export const GOATCOUNTER_CODE = basePath === "" ? safeCode(process.env.NEXT_PUBLIC_GOATCOUNTER_CODE) : "";

function safeCode(code: string | undefined): string {
  return code && /^[a-z0-9-]+$/.test(code) ? code : "";
}

/** The click events. Their names are the paths GoatCounter records, the same in every language. */
export const EVENTS = {
  githubLanding: "github-landing",
  githubBook: "github-book",
  aboutBook: "about-book",
  aboutBookCover: "about-book-cover",
  aboutBookTitle: "about-book-title",
  bookPdf: "book-pdf",
  bookExamples: "book-examples",
  githubNextBook2: "github-next-book-2",
  aboutNextBook2: "about-next-book-2",
  aboutNextBook2Cover: "about-next-book-2-cover",
  aboutNextBook2Title: "about-next-book-2-title",
  githubZ80Book: "github-z80-book",
  aboutZ80Book: "about-z80-book",
  aboutZ80BookCover: "about-z80-book-cover",
  aboutZ80BookTitle: "about-z80-book-title",
  z80Hungarian: "z80-book-hungarian",
  z80Sample: "z80-book-sample",
  z80Examples: "z80-book-examples"
} as const;

/** An Amazon store's event on the Next book's page: `amazon-` and the store's region code, e.g. "amazon-gb" */
export function amazonEvent(region: string): string {
  return `amazon-${region.toLowerCase()}`;
}

/** An Amazon store's event on the Z80 book's page, per edition, e.g. "z80-kindle-amazon-gb" */
export function z80AmazonEvent(edition: string, region: string): string {
  return `z80-${edition}-${amazonEvent(region)}`;
}

/**
 * The attributes that make GoatCounter count a click on an element. The title is fixed, so the
 * dashboard does not show the element's (translated) text instead.
 */
export function countClick(event: string, title: string) {
  return { "data-goatcounter-click": event, "data-goatcounter-title": title };
}
