"use client";
/**
 * Makes the book pages' "More stores" menus (`details.bk-more`, AmazonStores.tsx) behave like menus:
 *
 * - When one opens, its list goes where it fits: upwards by default (book.css), downwards
 *   (`.bk-more-down`) when there is more room below the button than above it; from the button's left
 *   edge rightwards, or from its right edge leftwards (`.bk-more-left`) when it would run off the
 *   window on the right. When the list fits on neither side, the page scrolls just enough to show it.
 * - A click outside an open menu, or Esc, closes it; Esc gives the focus back to its button.
 *
 * Without script the menus still open (upwards) and their links work.
 */
import { useEffect } from "react";

const MENU = "details.bk-more";

function place(menu: HTMLDetailsElement) {
  const list = menu.querySelector<HTMLElement>(".bk-more-list");
  if (!list) return;
  const button = menu.getBoundingClientRect();
  // --- The header stays at the top of the window and hides what is under it
  const header = Math.max(document.querySelector("header")?.getBoundingClientRect().bottom ?? 0, 0);
  const above = button.top - header;
  const below = window.innerHeight - button.bottom;
  const needed = list.offsetHeight + 8;
  menu.classList.toggle("bk-more-down", needed > above && below > above);
  const width = document.documentElement.clientWidth;
  menu.classList.toggle("bk-more-left", button.left + list.offsetWidth > width - 8 && button.right - list.offsetWidth >= 8);
  // --- Fits on neither side: scroll the page by what is hidden
  const rect = list.getBoundingClientRect();
  const hidden = rect.bottom > window.innerHeight ? rect.bottom - window.innerHeight + 8 : rect.top < header ? rect.top - header - 8 : 0;
  if (hidden) window.scrollBy({ top: hidden, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

export default function StoreMenus() {
  useEffect(() => {
    const menus = () => Array.from(document.querySelectorAll<HTMLDetailsElement>(`${MENU}[open]`));
    // --- "toggle" does not bubble, so it is caught on the way down
    const onToggle = (e: Event) => {
      const menu = e.target;
      if (menu instanceof HTMLDetailsElement && menu.matches(MENU) && menu.open) place(menu);
    };
    const onClick = (e: MouseEvent) => {
      for (const menu of menus()) if (!menu.contains(e.target as Node)) menu.open = false;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      for (const menu of menus()) {
        menu.open = false;
        menu.querySelector("summary")?.focus();
      }
    };
    const onResize = () => menus().forEach(place);
    document.addEventListener("toggle", onToggle, true);
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("toggle", onToggle, true);
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, []);
  return null;
}
