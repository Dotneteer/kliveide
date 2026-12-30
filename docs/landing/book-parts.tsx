/**
 * What the pages of the author's two published books share (BookPage.tsx, Z80BookPage.tsx): the icons, the
 * download buttons, and the helpers for file sizes and for texts with elements in them.
 */
import type { ReactNode } from "react";
import { countClick } from "./analytics";

export const DOWNLOAD_ICON = (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path d="M12 3v12m0 0-5-5m5 5 5-5M4 19h16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const FOLDER_ICON = (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path d="M4 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
  </svg>
);

export const CART_ICON = (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path d="M3 4h2l2.4 11h11L21 8H6.2M9 20h.01M18 20h.01" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** "6.6 MB", "75 KB", with the language's decimal mark */
export function size(bytes: number | undefined, lang: string): string {
  if (bytes === undefined) return "";
  // --- From 1000 KB up in MB: "1 MB", not "1,019 KB"
  const mb = bytes >= 1000 * 1024;
  const value = mb ? bytes / 1024 / 1024 : Math.round(bytes / 1024);
  return `${new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(value)} ${mb ? "MB" : "KB"}`;
}

/** A catalog text with some placeholders replaced by elements (a file name in the mono face, ...) */
export function rich(text: string, parts: Record<string, ReactNode>): ReactNode[] {
  return text.split(/(\{\w+\})/).map((piece, i) => {
    const name = /^\{(\w+)\}$/.exec(piece)?.[1];
    return name && name in parts ? <span key={i}>{parts[name]}</span> : piece;
  });
}

/** A file to download: `size` is what follows the label ("PDF, 6.6 MB"), the rest its click event */
export type Download = { href: string; label: string; size: string; event: string; title: string };

/**
 * The download buttons: the book's PDF, filled with the accent, a sample beside the full book, and the
 * examples; any of them can be absent
 */
export function DownloadLinks({
  main,
  sample,
  examples
}: Readonly<{ main?: Download; sample?: Download; examples?: Download }>) {
  const link = (file: Download, icon: ReactNode, className: string) => (
    <a className={className} href={file.href} download {...countClick(file.event, file.title)}>
      {icon}
      {file.label} <span className="bk-size">{file.size}</span>
    </a>
  );
  return (
    <div className="lp-actions">
      {main && link(main, DOWNLOAD_ICON, "lp-button lp-button-primary")}
      {sample && link(sample, DOWNLOAD_ICON, "lp-button")}
      {examples && link(examples, FOLDER_ICON, "lp-button")}
    </div>
  );
}
