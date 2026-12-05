/**
 * GoatCounter on a page that counts (the landing pages and the book pages): its script, and the
 * client part that keeps counting across in-page navigation. Renders nothing where the build does
 * not count (analytics.ts).
 *
 * The script counts the page view of the page it loads on. Clicks on `data-goatcounter-click`
 * elements and the pages reached by an in-page navigation are counted by GoatCounterRoute; the
 * script's own click binding is off (`no_events`).
 *
 * A GoatCounter problem never shows on the screen: a blocked script changes nothing, and our own
 * calls go to `console.log` when they fail (plan §3).
 */
import { GOATCOUNTER_CODE } from "./analytics";
import GoatCounterRoute from "./GoatCounterRoute";

export default function GoatCounter() {
  if (!GOATCOUNTER_CODE) return null;
  return (
    <>
      <script
        data-goatcounter={`https://${GOATCOUNTER_CODE}.goatcounter.com/count`}
        data-goatcounter-settings='{"no_events": true}'
        async
        src="https://gc.zgo.at/count.js"
      />
      <GoatCounterRoute />
    </>
  );
}
