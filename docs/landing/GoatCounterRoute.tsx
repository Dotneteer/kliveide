"use client";
/**
 * The client half of GoatCounter (GoatCounter.tsx) on a page that counts:
 *
 * - **Clicks.** One listener on the document counts a click on any element with
 *   `data-goatcounter-click`, found when the click happens. GoatCounter's own binding (switched off
 *   with `no_events`) adds a listener to each element once, when its script loads, so an element
 *   that is rendered again later, by React or by an in-page navigation, would stop counting without
 *   a sign. A test run lost an "About the book" click that way.
 * - **Page views after an in-page navigation.** The landing page and the book page share a layout,
 *   so a link between them does not load a page. GoatCounter's script counts the page it was loaded
 *   on; this counts the pages reached after it.
 *
 * Every page that counts mounts this anew; the module-level flags survive the navigation. Errors go to
 * console.log only, never to the screen (plan §3).
 */
import { useEffect } from "react";

type GoatCounterApi = {
  count?: (vars: { path: string; title?: string; event?: boolean }) => void;
};

let loadedPageSeen = false;
let clicksWatched = false;

function goatcounter(): GoatCounterApi | undefined {
  return (window as unknown as { goatcounter?: GoatCounterApi }).goatcounter;
}

function countClick(e: MouseEvent) {
  // --- Main and middle button only, as GoatCounter's own binding (click and auxclick)
  if (e.type === "auxclick" && e.button !== 1) return;
  try {
    const target = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-goatcounter-click]") : null;
    const path = target?.dataset.goatcounterClick;
    if (!path) return;
    const gc = goatcounter();
    if (typeof gc?.count !== "function") return;
    gc.count({ path, title: target.dataset.goatcounterTitle ?? "", event: true });
  } catch (err) {
    console.log("GoatCounter: could not count a click:", err);
  }
}

export default function GoatCounterRoute() {
  useEffect(() => {
    if (!clicksWatched) {
      clicksWatched = true;
      // --- Capture phase: a handler that stops the click's propagation cannot hide it
      document.addEventListener("click", countClick, true);
      document.addEventListener("auxclick", countClick, true);
    }
    if (!loadedPageSeen) {
      loadedPageSeen = true;
      return;
    }
    try {
      const gc = goatcounter();
      // --- No script (blocked, or still loading: then it counts this page itself when it arrives)
      if (typeof gc?.count !== "function") return;
      gc.count({ path: location.pathname + location.search });
    } catch (err) {
      console.log("GoatCounter: could not count this page:", err);
    }
  }, []);
  return null;
}
