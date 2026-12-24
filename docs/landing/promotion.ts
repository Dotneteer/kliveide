/**
 * The free days of the Z80 book's Kindle ebook on Amazon. Amazon sets them in Pacific Time (GMT-8 in
 * winter). A new promotion only needs new times here; a past one shows nothing.
 */
export type Promotion = { start: string; end: string };

export const Z80_KINDLE_FREE: Promotion = {
  start: "2026-12-25T00:00:00-08:00",
  end: "2026-12-26T23:59:00-08:00"
};

/** A promotion is announced from the moment it is published on the site until its end */
export function isPromotionOver(promotion: Promotion, now: number): boolean {
  return now >= Date.parse(promotion.end);
}

/** "Dec 25, 9:00 AM": a promotion's start or end in the page's language and the reader's time zone */
export function promotionTime(time: string, lang: string, timeZone?: string): string {
  return new Intl.DateTimeFormat(lang, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone
  }).format(new Date(time));
}
