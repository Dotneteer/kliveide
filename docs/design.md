# Design: Klive IDE website

The locked system of the website (`docs/`): the landing page and the documentation. Hallmark reads
this first when it is run from this folder, and every page shares it; it never deals a theme here.
Change it on purpose; the file is the rule.
The reasons behind each rule are in `dev/ai/ui-theming-intent-and-lessons.md` ("The Website Wears The
App's Palette"); where the two differ, that file wins and this one is corrected.

## System
- Genre: modern-minimal (a developer tool), with a long-document body for the docs.
- Shape of the landing page: a data sheet. The first screen is the headline and its actions on the
  left (5fr) with the screenshot carousel on the right (7fr), both whole without scrolling; under it
  the "At a glance" facts, then tables (machines, also included, write/build/run/debug) and feature
  rows always text left and picture right.
- Theme: custom, the app's own palette (vibe: "the IDE's own colours, a data sheet").
- Posture: restrained. The one accent is Sinclair Blue; the four Spectrum colours appear only as
  the 6px rule above the header (on every page, landing and docs alike, as part of the one header)
  and the square before each feature heading on the landing page, never as a band, a block or behind
  running text.

## Tokens
`docs/app/tokens.css` is the source of truth, and `test/docs/site-tokens.test.ts` keeps it equal to
the app's L1 values (`src/renderer/theming/tokens/palette.ts`). The light theme is derived from the
dark one the way the app derives it; never tune one by hand. The roles:
- Paper: `--site-bg`, `--site-panel`, `--site-chrome`, `--site-raised`, `--site-hover`
- Ink: `--site-fg` (body text, full colour), `--site-muted` and `--site-subtle` (secondary details only)
- Rules: `--site-line`, `--site-line-strong`. Sections are not divided by rules: every other section
  is a full-width band on `--site-chrome` (`.lp-band`: Machines / Also included and What Klive does),
  with a hairline at its top edge. No 2px text-colour rules anywhere.
- Accent: `--site-accent`, `--site-on-accent`, `--site-accent-soft`
- Spectrum: `--site-stripe-*` (the rule), `--site-spectrum-*` (the feature squares)
- Type: `--site-font-display` and `--site-font-body` are both Overpass, with its real italic;
  `--site-font-mono` is Overpass Mono, for code and values (a version number, a file name) only.
  The fonts are committed (`docs/fonts/`), generated into `docs/app/fonts.ts`.

## Type
- Headings 700, normal letter spacing, one colour.
- Labels are bold body type in sentence case: never uppercase, never letter-spaced, never mono.
- Links are underlined, without arrows.

## Controls
- Button (`.lp-button`): 1px `--site-line-strong` border, 6px radius, weight 600, never wraps.
  The primary (Download) fills with the accent.
- Small controls (carousel arrows, dots, theme toggle): 2rem square, 6px radius, hover on
  `--site-hover`.
- The frame is shared: the landing page's header, main column and footer and the docs' navbar stand
  at one width (`--site-content-width`, 82rem: exactly the docs' sidebar, article and table of
  contents, with an equal 2.5rem gap on each side of the article), one gutter (`--site-gutter`) and one header height
  (`--site-header-height`, 64px), all in `app/tokens.css`; Nextra's `--nextra-content-width` is set
  from them. Moving between the landing page and the docs moves nothing in the header.
- **One header on every page**, item for item: the 6px rule, then the brand, the five area links
  beside it, and on the right the language, theme and GitHub buttons. The docs' navbar is Nextra's,
  restyled to it (`custom.css`), and adds only the search field before the tools. The shared parts
  (rule, icon buttons, language menu, the menu button) are one stylesheet, `app/site-header.css`,
  and one set of components (`page-components/SiteIcons.tsx`, `SiteMenu.tsx`); the link names are
  the landing catalog's, never suffixed with "(English)".
- The header is one sticky, solid row. In the docs, whose search field takes room, the links and
  GitHub move into the menu button between 1240px and Nextra's phone layout (767px), where Nextra's
  own menu (the sidebar) takes over. On the landing page: below 900px its links and GitHub move into a `<details>`
  menu, and below 420px the language button keeps only its globe: every language fits 320px.

## The books
- The author's two published books, *Unraveling the ZX Spectrum Next* and *Unraveling the Z80 CPU
  Programming*, and the announced Volume 2 of the first are promoted like the download: one card in the first screen under the Download button
  (`landing/BookCard.tsx`), the page's one panel tinted with `--site-accent-soft` and edged with the
  accent. Each book is a row, the Next book first, then the Z80 book, then the
  announced one (the author's order), with a hairline between them.
  The card has no buttons: it only leads to the books' pages, which have the free downloads and the
  Amazon stores (the author's decision). A cover links to its book's page. A row's heading is the book's English title alone, so it wraps the same in every
  language; "free" is in the translated sentence under it (a translated "Free
  book:" before the title wrapped in four of the five languages). The heading and an "About the
  book" link on its own line under the sentence both lead to the book's page (the author wants a
  visible link, not only an underlined heading), and the sentence keeps to two
  lines in every language from 360px up: about 60 characters beside a 2.75rem thumbnail.
  Only 320px takes three. Three rows are tall, so the card's type is small (a 1rem title, 0.875rem text)
  and its gaps tight, and in windows up to 800px tall the gaps above it shrink (`.lp-top` in
  `landing/landing.css`).
- **An announced book's row** shows its English subtitle in the sentence's place, because both Next books
  have the same title, and in bold when it comes ("Coming in Q1 2027") before "About the book", on the
  same line where both fit. It never offers anything to download or buy.
- The card's bottom is the carousel's bottom at every width above the stack (960px): both hero
  columns stretch, the card takes `margin-top: auto`, the carousel sits at the end of its column.
- The Next book's page, `/unraveling-book/` (the address the book prints) and `/<lang>/unraveling-book/`,
  is translated like the landing page and uses its header, footer, column, buttons and bands; the
  language menu stays on the book's page. The book's own words stay English. Cover first, downloads with their sizes,
  the book in numbers, its parts, the examples, and the download again at the end.
- The printed book is sold on Amazon. The book's page shows both ways to get it in the first screen,
  without scrolling: the free downloads, then "Buy the printed book" with the UK, German, Spanish and
  US stores as buttons and the other stores in a "More stores" menu (a native `<details>`, like the
  header's menu). The menu must open without scrolling: its list opens upwards in two columns (the
  button sits near the bottom of the first screen), and `landing/StoreMenus.tsx` turns it downwards or
  leftwards where it fits better, scrolls the page only when it fits on neither side, and closes it on
  a click outside or Esc. On phones the list shows the country names only, in two columns. The stores are one list, `AMAZON_STORES` in `landing/book.ts`, checked by hand: a
  store goes in only once it lists the book. A button shows the store's address, which needs no
  translation; the menu names the countries with `Intl.DisplayNames`, sorted in the page's language.
  Every store opens in a new tab. The store buttons are lighter than the downloads (the book is free,
  the print is the extra). To keep the stores in the first screen, the cover is sized by the window's
  height too, windows under 760px tall get a smaller title and lead, and on phones the cover shrinks
  and the lead moves under the stores; a phone still scrolls a little to the stores.
- The Z80 book's page, `/unraveling-z80/` (also an address the book prints) and
  `/<lang>/unraveling-z80/` (`landing/Z80BookPage.tsx`), is the same page for a book that is sold: the
  main download is the free sample, never called the book, and the chapters in the sample are marked.
  It adds four pages of the sample as pictures (made by the sync script, found by their figures'
  captions), a "Where to start" table for three kinds of readers, and a link to the Next book. The
  full book is sold as a paperback and a Kindle ebook, so there are two rows of store buttons, the
  paperback first (`landing/AmazonStores.tsx`, shared with the Next book's page). Each edition has its
  own ASIN and its own stores (`Z80_EDITIONS` in `landing/z80-book.ts`): Amazon does not sell an ebook
  in the same countries as a printed book. A Kindle promotion is announced beside that row's heading
  (`landing/PromotionNotice.tsx`, its times in `landing/promotion.ts`), in the reader's own time. The
  browser adds the line, never the build, so a static page cannot show an expired promotion.
  The Hungarian page alone differs: the full Hungarian book is a free PDF, so it is the main download,
  the sample is a plain button beside it, the page count is the Hungarian edition's, and the sample and
  the stores are called English.
- The announced book's page, `/unraveling-book-2/` and `/<lang>/unraveling-book-2/`
  (`landing/NextBook2Page.tsx`), is the other book pages' first screen alone: the cover, the title, the
  subtitle, when the book comes, one sentence on how (the PDF free, the colour print on Amazon, both in
  the future tense), that the planned table of contents is shown there in January 2027, and a link to Volume 1's page. The author publishes no other fact yet, so the page adds none; the
  room is filled by larger lines, and by a larger cover on phones. What to replace when the book is
  published is in `docs/books/unraveling-next-2/README.md`.

## Statistics
- The landing pages and the book pages count visits and a few clicks with GoatCounter (cookie-free,
  hosted, account `dotneteer`); the plan is `dev/plans/GOATCOUNTER_STATS_PLAN.md`. The counts live in
  GoatCounter, never in the site, so a deploy cannot lose them.
- What is counted: those pages' views; the GitHub link (icon and menu item, per page); the book card's
  three links per book ("About the book", cover, title); every download button of the two published books' pages; every Amazon store, per book and edition. The event names are in `landing/analytics.ts`, shared by the pages and
  the stats page, and are the same in every language. A visitor counts once per page or link in 8
  hours: GoatCounter's own rule, fixed on goatcounter.com.
- Only the production build counts: `deploy-doc.yml` passes `NEXT_PUBLIC_GOATCOUNTER_CODE` (the
  repository variable `GOATCOUNTER_CODE`), previews and local builds have none, and the script skips
  localhost anyway. The docs pages carry no script.
- Clicks are counted by one listener on the document (`landing/GoatCounterRoute.tsx`), which finds the
  `data-goatcounter-click` element when the click happens. GoatCounter's own binding (`no_events`,
  off) adds a listener to each element once, at load, and an element rendered again later stops
  counting without a sign: a test run lost a click that way.
- The landing and book pages share a layout, so a link between them does not reload the page and
  GoatCounter's script would miss the new page. `GoatCounterRoute` counts it.
- **A GoatCounter problem never shows on the screen** (the author's rule): a blocked script changes
  nothing, and our own code reports failures with `console.log` only.
- The footer says "Anonymous visit counts by GoatCounter, without cookies." on the pages that count.
- The author's stats page, `/klive-live-stats/`, is linked from nowhere, `noindex`, not in search and
  not counted. It reads the GoatCounter API in the browser with a token that can only read statistics
  (the repository secret `GOATCOUNTER_STATS_TOKEN`, which release.yml passes on to deploy-doc.yml).
  The token is therefore visible in the page's code; the author accepts that, and revoking it in
  GoatCounter and redeploying with a new one cuts it off. A count it cannot read shows "–".
- The page's charts are one series each, so one hue, the accent, with the value at each bar's end and
  the labels in the text colours. English only: it is the author's page.

## At a glance
- Two groups of facts under the sheet's 2px rule, no panel: "Get it" (version, platforms, licence)
  and "Write in" (languages, tools), each a bold heading over one or two sentences. They use the
  hero's columns (5fr / 7fr), so each group stands under the hero half above it, and stack below
  960px. The section's "At a glance" heading is for screen readers only. The version is the only mono
  value. No pills, tags, cards or label/value grids.

## Docs pages
- Running text stops at 62ch (about 86 characters); figures, screenshots, code and tables keep the
  full column. Headings are balanced.
- Nextra's search field has an edge of half the text colour over the page (3:1 or better).
- Klive's own pages pass `doc:check:prose` (no em dashes, buzzwords or filler; Under the Hood keeps
  its author's voice); a line that must keep one says why with `{/* prose-ok: <why> */}`.
- A link points at the page itself, never at an old address in `docs/redirects.json`.

## Pictures
- Real screenshots only, generated by `dev/scripts/doc-shots/` recipes (`landing.cjs` for the landing
  page, `guides-*` for the guides). Docs screenshots are dark whatever the page's theme.
- The carousel is on the first screen and always whole: its 16:10 frame takes the hero column's width
  or 1.6 times the height left below the header, whichever is smaller (centred when the hero stacks
  below 960px).
- Every landing picture is a plain link to its file and opens in the inset viewer
  (`docs/landing/ImageViewer.tsx`): fitted, never scrolled.
- **The signature is reverse debugging**, the carousel's first item: a 9-second loop recorded with
  Klive's own IDE + Emulator recording (`dev/scripts/doc-shots/recipes/landing-reverse.cjs`), never a
  mock. It starts on the first screen at 1280 x 800. Accuracy stays a feature row, not the hero:
  Fuse is the accepted accuracy reference, and the page claims no "most accurate".

## Motion
- Character: calm. The carousel advances every five seconds and stops only by its pause button;
  reduced motion turns off the flying, not the advancing. Transitions list their properties
  (background, filter, opacity), 0.15s; under reduced motion they end at once.
- The video slide is muted, started by script, and plays once before the carousel moves on; the
  pause button pauses it. Under reduced motion, and without script, it stays on its poster.

## Waivers
Hallmark rules this site breaks on purpose, each with its reason:
- **58, about 80 words per screen, and the hero's "headline, one sentence, actions".** Waived: the
  landing page is a data sheet, and its "At a glance" facts follow the first screen on purpose.
  The feature texts are kept to about 30 words each so no screen runs far past the limit.
- **59, 120px between sections.** Waived (confirmed by the author): the sheet's sections are
  divided by alternating chrome-tone bands, not by space alone, with one gap token
  (`--lp-section-gap`, 3rem) inside and between them.
- **78, section headings about 52px.** Waived (confirmed by the author): a data sheet's section
  headings label the table under them. They are 2rem (32px), above the feature headings (1.75rem)
  they contain, never below them.
- **44c, the hero fills the first screen.** Answered: the hero's picture is the carousel beside the
  headline, whose video starts on the first screen.
- **77, thin sections** (the write/build/run/debug table, Install Klive). Waived: a four-column
  table and the closing download are the sheet's own forms, not sections that need a picture.
- **19, em and en dashes: not waived on the landing page** (none in any landing text, translations
  included); in the documentation the prose check reports them, outside the book and the Library.

Kept from Hallmark, not waived: no label above a heading (54; the Spectrum square sits on the
feature heading itself), and a solid, not see-through, header (42; it stays sticky).

## Exports
None. The tokens are plain CSS custom properties in `docs/app/tokens.css`.
