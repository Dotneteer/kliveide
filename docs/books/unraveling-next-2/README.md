# Unraveling the ZX Spectrum Next, Volume 2

The announcement of *Unraveling the ZX Spectrum Next, Volume 2: Apps and Games That Own the Machine*,
coming in the first quarter of 2027. The website shows the title, the subtitle, the cover and that date,
and on the book's page that the PDF will be free and the printed colour book available on Amazon, that
the planned table of contents is shown there in January 2027, and a link to Volume 1's
page. It says nothing else about the book until the author publishes more.

| Here | What it is |
| --- | --- |
| `cover.png` | The cover's source picture (1800 x 2700), copied from the book's repository (`zx-next-book/volume-2/figures/cover-art/cover.png`) |
| `book.json` | The title and the subtitle, English in every language |
| `docs/public/images/books/unraveling-next-2/cover-*.webp` | The cover at 240, 720 and 1500 pixels wide |

These files are kept by hand. Volume 1's folders (`docs/books/unraveling-next/`,
`docs/public/images/books/unraveling-next/`) belong to its sync script, so nothing of this volume goes there.

After replacing `cover.png`, make the web sizes again from the repository's root:

```bash
node -e 'require("./dev/scripts/book-sync.cjs").writeCovers("docs/books/unraveling-next-2/cover.png", "docs/public/images/books/unraveling-next-2")'
```

## Where the book appears

- The landing page's card (`docs/landing/BookCard.tsx`): the third row, after the two published books.
- The book's own page (`docs/landing/NextBook2Page.tsx`): `/unraveling-book-2/` in English and
  `/<lang>/unraveling-book-2/` in the other site languages.
- The author's statistics page: its views, its GitHub link and the row's three links (`EVENTS` in
  `docs/landing/analytics.ts`).

The facts are read in `docs/landing/next-book-2.ts`. The date is in the landing catalog
(`docs/i18n/landing/`): `book.next2Coming`, on the card and the page, and `next2Page.meta.description`.

## In January 2027: the planned table of contents

The page promises it (`next2Page.toc`). Add the chapters to `book.json`, show them on the page as
`BookPage.tsx` does ("What is inside", `bk-parts`), and remove `next2Page.toc` from the page and the catalogs.

## When the date changes

Edit both texts in `en.json`, translate them with `doc:i18n:todo` / `doc:i18n:merge`, and correct the
date in this file, `docs/design.md` and `dev/ai/docs-site.md`.

## When the book is published

- `cover.png` and its web sizes, if the final cover differs.
- `book.next2Coming`: on the card, a sentence about the book, as the other rows have (`text` instead of
  `subtitle` and `coming` in `BookCard.tsx`). The row must still tell the two volumes apart, because
  their titles are the same.
- The page: the announcement and `next2Page.plan` (the PDF will be free, the print on Amazon) give way to how to get the book, and `next2Page.meta.description` says what
  the book is. `BookPage.tsx` and `Z80BookPage.tsx` are the models.
- `book.json`, if the page needs more facts; write them with a sync script then, like the other books'.
- The descriptions of the announcement in `docs/design.md`, `dev/ai/docs-site.md` (D12) and this file.
- Keep the address.
