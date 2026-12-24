# GoatCounter statistics for the website

Status: **implemented** (2026-12-05), waiting for the first production deploy's check (§6, step 6).
The GoatCounter account exists: its code
is `dotneteer` (dashboard `https://dotneteer.goatcounter.com`, counting endpoint
`https://dotneteer.goatcounter.com/count`).

Count a few things on kliveide.net with GoatCounter (free, cookie-free, hosted) and show the counts on
an unlisted page, `/klive-live-stats/`. GitHub Pages serves static files only, so the counts live in
GoatCounter, never in the site: a deploy can neither lose nor reset them.

## 1. What is counted

| Counter | How | GoatCounter path |
|---|---|---|
| Landing page hits | page view, automatic | `/`, `/de/`, `/es/`, `/hu/`, `/pt-BR/`, `/pt-PT/` |
| GitHub link from the landing page | click event on the header's GitHub icon and the menu's GitHub item | `github-landing` |
| GitHub link from the book page | the same links in the book page's header | `github-book` |
| "About the book" (landing card) | click event | `about-book` |
| The card's cover and title (also lead to the book page) | click events | `about-book-cover`, `about-book-title` |
| Book downloads | click event on every "Download the book" button (three on the book page) | `book-pdf` |
| Examples downloads | click event on every "Download the examples" button | `book-examples` |
| Amazon buttons and menu items | click event per store | `amazon-gb`, `amazon-de`, `amazon-es`, `amazon-us`, `amazon-br`, ... (`amazon-` + the store's `region`, lower case) |

The book page's own views (`/unraveling-book/`, `/<lang>/unraveling-book/`) are counted for free,
because the script runs there too. Event names are the same in every language. Only the landing pages
show which language was used.

## 2. How the site counts

- **The script:** GoatCounter's script tag (`data-goatcounter="https://<code>.goatcounter.com/count"`,
  `src="https://gc.zgo.at/count.js"`, `async`) goes on the landing pages and the book pages only:
  `app/(root)` and `app/[lang]` for `/`, `/<lang>/` and the two `unraveling-book` routes. It does not
  go on the documentation pages or on the stats page.
- **Production only:** the tag is rendered only when the build has `NEXT_PUBLIC_GOATCOUNTER_CODE` set
  and `NEXT_PUBLIC_BASE_PATH` is empty. `deploy-doc.yml` sets the code; preview builds
  (`/preview/<branch>`) and local builds leave it unset, so they never count. The script also ignores
  localhost by itself.
- **Click events:** each counted link gets `data-goatcounter-click="<path>"`. The script binds a click
  handler to every element with that attribute. Components that are shared with uncounted pages
  (`SiteHeader`, `SiteMenu`) take an optional event name as a prop, so the docs pages render no
  attribute. The Amazon links get theirs in `AmazonStores` (AmazonStores.tsx) from `AMAZON_STORES`.
- **New tabs and downloads:** GoatCounter's docs do not say whether a click on a `target="_blank"` or
  `download` link is always recorded. Verify it on the first deploy (§6). If clicks go missing, replace
  the attributes with a small client handler that calls `window.goatcounter.count({ path, event: true })`
  on `pointerdown`.

## 3. Errors stay off the screen

A GoatCounter problem never shows anything on the screen; at most a short `console.log` line.

- **Counting:** a blocked or failed `count.js` changes nothing on the page. The links work as they
  do now, and no code of ours waits on GoatCounter. Our own code (the stats page, the §2 fallback
  handler) checks that `window.goatcounter` exists before calling it and wraps every call in
  `try/catch` with a short `console.log("GoatCounter: …")`.
- **The stats page:** if a request fails (network, 401, rate limit, unexpected JSON), the page still
  shows its layout. Counts it could not get read `–`, and charts with no data are left empty. The
  reason goes to `console.log` only: no banner, no alert, no error text in the page.

## 4. The stats page: `/klive-live-stats/`

- **The route:** a static route, `app/(root)/klive-live-stats/page.tsx`, English only (it is the
  author's page, so its few texts stay in the component instead of the landing catalog).
  - It has `robots: { index: false, follow: false }` and is linked from nowhere.
  - It has no `data-pagefind-body`, so search never indexes it.
  - It carries no GoatCounter script, so viewing it is not counted.
  - It needs one new line in `docs/goldens/docs-routes.golden.txt`.
- **Reading the counts:** the page is a client component that reads the counts from the GoatCounter API
  in the browser. The API allows this: `Access-Control-Allow-Origin: *`, with `Authorization` allowed
  in the preflight (checked 2026-12-05). It makes two requests (the limit is 4 per second):
  1. `GET /api/v0/stats/hits?start=<the site's start date>&limit=100`. The response gives each path's
     total, which is **All**.
  2. `GET /api/v0/stats/hits?start=<the earlier of this month's 1st and this week's Monday>&group=day&limit=100`.
     The page sums the daily stats into **Today**, **This week** (Monday to today) and
     **This month**.
- **Timezone:** set the GoatCounter site's timezone to the author's (Settings). Check during
  implementation which zone the daily buckets use, and label the page "Times in <zone>".
- **The token:** a GoatCounter API token with only the **Read statistics** permission. It lives in the
  repository secret `GOATCOUNTER_STATS_TOKEN`, and `deploy-doc.yml` passes it to the build as
  `NEXT_PUBLIC_GOATCOUNTER_STATS_TOKEN`. It is never in git.
  - It does end up in the published page's JavaScript. Anyone who finds the page can read the
    statistics, which the author accepts. It cannot change anything.
  - To cut it off, delete it in GoatCounter and redeploy with a new one.
- **Layout:**
  - **Period switch:** All, Today, This week, This month. The selected period is remembered in
    `localStorage`, wrapped in try/catch.
  - **Summary row:** one large figure per counter (landing hits, GitHub, About the book, book
    downloads, examples downloads, Amazon clicks), each with the other three periods in small type.
  - **Bar charts,** for the selected period:
    - landing hits by language;
    - GitHub clicks, landing page against book page;
    - "About the book": link, cover and title;
    - downloads: PDF against examples;
    - Amazon clicks by store, largest first.
  - **Chart style:** horizontal bars in plain CSS, with the value printed at each bar's end. Charts are
    left out where there is a single value. No chart library, so the page stays within
    `doc:check:weight`.
  - **Theming:** the site's tokens (`app/tokens.css`), light and dark, readable at phone width.
  - **Refresh:** a "Refresh" button and the time of the last successful load. The page does not poll.

## 5. Decisions (all settled 2026-12-05)

1. **Visitors or clicks: decided (2026-12-05), GoatCounter's default.** A visitor counts once per
   path per 8-hour session, so "book downloads" means people who downloaded, not download clicks.
   - The 8 hours is fixed on goatcounter.com: it is `SessionTime` in GoatCounter's source and no
     setting changes it.
   - A shorter window (2 hours was asked) would need our own repeat check in the browser, sending
     every hit with `no_session`. The author chose the default instead.
2. **The card's cover and title: decided (2026-12-05), counted** as their own events
   (`about-book-cover`, `about-book-title`) beside `about-book`, as in §1.
3. **Privacy note: decided (2026-12-05), added.** GoatCounter sets no cookies and stores no personal
   data, so no consent banner is needed. The footer gets one sentence, "Anonymous visit counts by
   GoatCounter, without cookies.", as a landing-catalog text through `t()`. It is shown on the
   pages that count (the landing and book pages).

## 6. Steps

1. **Account (author):** set up the GoatCounter site and token (§7). Add the repository secret and
   variable.
2. **Counting:** add the conditional script tag and the event attributes from §1 and §2, and wire
   `NEXT_PUBLIC_GOATCOUNTER_CODE` into `deploy-doc.yml` only.
3. **Stats page:** add the route, the API client (with the error rule of §3) and the charts. Update the
   route golden.
4. **Records:**
   - `docs/design.md`: a "Statistics" section with what is counted, why production only, the token's
     exposure and the error rule.
   - `dev/ai/docs-site.md`: one line pointing to it.
   - An `internal` changeset.
5. **Checks:**
   - Run `npm run doc:build && npm run doc:check`.
   - Build once with a test code and confirm that the docs pages and preview builds render no script.
   - Confirm the stats page with the token missing: all `–`, a console line, nothing on screen.
6. **After the first production deploy:**
   - Click each counted link once: both GitHub links, the three card links, a download from each
     place, a store button and a menu store.
   - Within a minute, check that each event appears in the GoatCounter dashboard, `target="_blank"`
     and `download` links included (§2).
   - Then check the stats page against the dashboard.

## 7. Setting up the GoatCounter account (the author does this)

Creating the account and choosing the password are the author's steps. **Never paste the API token
into a chat**: it goes straight into the GitHub secret.

1. **Sign up:** open <https://www.goatcounter.com/signup> and fill in the form.
   - **Account name:** for example `klive` (if it is taken, try `kliveide`). This is the site code:
     the dashboard is then `https://klive.goatcounter.com`.
   - **Site domain:** `kliveide.net`.
   - **Email and password:** an email address and a password of at least 8 characters.
   - **Human check:** answer it.
2. **Settings:**
   - **Timezone:** set it to your own.
   - **Ignore IPs (optional):** add your own IP, so your visits are not counted. Visiting
     `https://kliveide.net/#toggle-goatcounter` once in each of your browsers does the same.
   - **Visitor counter:** leave "Allow adding visitor counts on your website" off. The stats page
     uses the API instead.
3. **API token:**
   - Open the account name in the top menu, then **API**, and create a token named `klive-live-stats`.
   - Tick only **Read statistics**.
   - Copy the token.
4. **GitHub:** in `Dotneteer/kliveide` → Settings → Secrets and variables → Actions:
   - **Secret** `GOATCOUNTER_STATS_TOKEN`: the token.
   - **Variable** `GOATCOUNTER_CODE`: the account name (e.g. `klive`). It is not a secret: it is in
     every page's script tag anyway.
5. **Tell the implementing session the account name** (never the token).

GoatCounter's free plan is for "reasonable public usage": personal sites and small or medium
businesses are welcome, and it sets no numeric limit. Donations go through GitHub Sponsors.

## As built (2026-12-05)

- The landing and book pages share a layout, so a link between them is an in-page navigation and
  GoatCounter's script, which counts on a page load only, would miss the new page.
  `landing/GoatCounterRoute.tsx` counts it (`goatcounter.count({ path })`).
- Clicks are counted by one capture-phase listener on the document, which finds the
  `data-goatcounter-click` element when the click happens; GoatCounter's per-element binding is off
  (`no_events`). The per-element binding lost an "About the book" click in a test run against the real
  account: a listener added once at load is lost when the element is rendered again.
- Tested against the real account from a local build (2026-12-05): the hits arrived only after the
  author's own IP left "Ignore IPs" (GoatCounter answers `202` with an `X-Goatcounter: ignored because
  ...` header for an ignored IP, which a browser cannot read).
- New-tab, download and leave-the-page links all count: GoatCounter sends with
  `navigator.sendBeacon`, which survives the page going away. Each was sent and accepted in the test
  run; the live site is still to be checked (§6, step 6).
- Every event has a fixed `data-goatcounter-title`, so the dashboard never shows the link's translated
  text instead.
- release.yml passes `GOATCOUNTER_STATS_TOKEN` to deploy-doc.yml explicitly: a called workflow gets
  no secrets otherwise, and a release deploy would publish a stats page without its token.
- The downloads are two summary tiles, not a chart: each is a single counter.
- The stats page was checked with a dummy token (GoatCounter answered 401: one console line, every
  count "–", nothing on the screen) and with sample data for the period sums.

