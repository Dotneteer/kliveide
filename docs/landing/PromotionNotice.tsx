"use client";
/**
 * The line that announces a promotion (promotion.ts), and never an expired one. The site is static, so
 * a build cannot know when its page is read: the line is not in the page's HTML, and the browser adds
 * it only while the promotion is not over. It checks again every few seconds, so the line also leaves
 * a page that stays open past the end. Without script nothing is announced.
 *
 * The times are the reader's own, which only the browser knows. `text` has the placeholders {from} and
 * {to}.
 */
import { useEffect, useState } from "react";
import { isPromotionOver, promotionTime, type Promotion } from "./promotion";

type Props = { promotion: Promotion; text: string; lang: string };

export default function PromotionNotice({ promotion, text, lang }: Readonly<Props>) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const check = () => setShown(!isPromotionOver(promotion, Date.now()));
    check();
    const timer = window.setInterval(check, 5000);
    return () => window.clearInterval(timer);
  }, [promotion]);
  if (!shown) return null;
  return (
    <p className="bk-promotion">
      {text
        .replace("{from}", promotionTime(promotion.start, lang))
        .replace("{to}", promotionTime(promotion.end, lang))}
    </p>
  );
}
