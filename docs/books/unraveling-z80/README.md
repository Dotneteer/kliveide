# Unraveling the Z80 CPU Programming

István Novák's book on Z80 programming, as the website publishes it: a free sample, the book's
examples and the full Hungarian book. The full English book is sold on Amazon and is never copied here;
the Hungarian edition (*Kibogozzuk a Z80 CPU programozását*) is a free PDF. The book is written and built in its own
repository (`unraveling-z80`); nothing here but this file is edited by hand.

| Here | What it is | Made by |
| --- | --- | --- |
| `examples/spectrum48/` | The ZX Spectrum 48K samples, a Klive project | the sync script |
| `examples/southern-cross/` | The Southern Cross samples, a Klive project | the sync script |
| `cover.png` | The cover's source picture (1800 x 2700), the first page of the free sample | the sync script |
| `book.json` | The facts for a page about the book: pages, the sample's size, chapters (`inSample` marks the free ones), the samples of each machine | the sync script |
| `docs/public/books/unraveling-the-z80-cpu-programming-sample.pdf` | The free sample | the sync script |
| `docs/public/books/unraveling-the-z80-cpu-programming-hu.pdf` | The full Hungarian book, free | the book repository's **Publish to Klive IDE** workflow, not the sync script |
| `docs/public/images/books/unraveling-z80/cover-*.webp` | The cover at 240, 720 and 1500 pixels wide | the sync script |
| `docs/public/images/books/unraveling-z80/page-*.webp` | The sample's pages that the book's page shows, found by their figures' captions (`SHOWN_FIGURES` in the script) | the sync script |
| `docs/public/books/unraveling-the-z80-cpu-programming-examples.zip` | Both example projects, zipped (git-ignored) | every docs build |

## A new edition

The usual way is the book repository's **Publish to Klive IDE** workflow
(`unraveling-z80/.github/workflows/publish-to-klive.yml`), started by hand from its Actions tab on
the branch to publish. It works like the Next book's (`docs/books/unraveling-next/README.md`): it
builds the free sample, runs the sync script below into a kliveide checkout, and opens or updates a
pull request here from `book/unraveling-z80-sync`. The workflow also copies the full Hungarian PDF into
`docs/public/books/`; the sync script never touches it. `book-pr-check.yml` checks the pull request, and
merging it deploys the website. It needs the `KLIVEIDE_PR_TOKEN` secret in the book repository.

By hand: build the sample there (`make sample`), then here:

```bash
node dev/scripts/sync-z80-book.cjs ../unraveling-z80
```

The script needs poppler (`pdfinfo`, `pdftoppm`) and the docs site's `sharp` (`npm run doc:install`).
Commit what it changed. The parts it shares with the Next book's script are in
`dev/scripts/book-sync.cjs`.

`book.json` describes the English edition. When the Hungarian PDF's page count changes, update
`Z80_HUNGARIAN_PAGES` in `docs/landing/z80-book.ts` by hand; its size is read from the file.

## The examples zip

The book promises both projects in one download. `dev/scripts/build-doc-assets.cjs` zips `examples/`
into one folder named `unraveling-z80-examples`, the name the book's own `make examples` uses. The
`klive.project` files have no `media`, `viewOptions`, `workspaceSettings` or `debugger`, the author's own
machine and IDE state; the sync script removes them, so that opening a project in Klive is no change here.

## Where the book appears

- The landing page's card (`docs/landing/BookCard.tsx`), under the Next book.
- The book's own page (`docs/landing/Z80BookPage.tsx`): `/unraveling-z80/` in English and
  `/<lang>/unraveling-z80/` in the other site languages. **The book prints
  `https://kliveide.net/unraveling-z80` as the address of the examples and of the full book**, so the
  page must not move. Its texts are `z80Page.*` in `docs/i18n/landing/`. Only the Hungarian page offers the
  Hungarian PDF, as its main download; the `z80Page.hungarian.*` texts are used there alone.

The full English book is on Amazon as a paperback and a Kindle ebook. Each edition's ASIN and stores are in
`Z80_EDITIONS` in `docs/landing/z80-book.ts`. A store that sells one edition may not sell the other, so check
both before adding a store.
