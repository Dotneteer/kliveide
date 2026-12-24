/**
 * The Amazon stores that sell one edition of one of the author's books, on the book's page (BookPage.tsx,
 * Z80BookPage.tsx): the primary ones as buttons, the rest in a native disclosure menu (it works
 * without script, like the header's menu; StoreMenus places and closes it). Every link opens a new
 * tab. A button shows the store's address, which needs no translation; its tooltip and the menu name
 * the country in the page's language.
 */
import type { ReactNode } from "react";
import { amazonHref, type AmazonStore } from "./book";
import { CART_ICON } from "./book-parts";
import { countClick } from "./analytics";
import type { Translate } from "./i18n";

const CHEVRON_ICON = (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
    <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

type Props = {
  t: Translate;
  lang: string;
  /** Makes the heading's id unique: a page has the stores more than once */
  idPrefix: string;
  /** The heading over the buttons */
  title: string;
  stores: AmazonStore[];
  asin: string;
  /** A store's click event, and what starts its title in the statistics */
  event: (region: string) => string;
  eventTitle: string;
  /** Follows the heading on its line, where there is room */
  notice?: ReactNode;
};

export default function AmazonStores({ t, lang, idPrefix, title, stores, asin, event, eventTitle, notice }: Readonly<Props>) {
  const regions = new Intl.DisplayNames([lang], { type: "region" });
  const newTab = <span className="lp-sr-only"> {t("bookPage.buy.newTab")}</span>;
  const link = (store: AmazonStore, className?: string, children?: ReactNode) => (
    <a
      key={store.host}
      className={className}
      href={amazonHref(store, asin)}
      target="_blank"
      rel="noopener noreferrer"
      title={regions.of(store.region)}
      {...countClick(event(store.region), `${eventTitle}: ${store.host}`)}
    >
      {children ?? store.host}
      {newTab}
    </a>
  );
  const others = stores
    .filter((s) => !s.primary)
    .map((store) => ({ store, name: regions.of(store.region) ?? store.region }))
    .sort((a, b) => a.name.localeCompare(b.name, lang));
  return (
    <div className="bk-buy" role="group" aria-labelledby={`${idPrefix}-buy`}>
      <div className="bk-buy-head">
        <p id={`${idPrefix}-buy`} className="bk-buy-title">
          {CART_ICON}
          {title}
        </p>
        {notice}
      </div>
      <div className="bk-buy-stores">
        {stores.filter((s) => s.primary).map((store) => link(store, "lp-button bk-store"))}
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
