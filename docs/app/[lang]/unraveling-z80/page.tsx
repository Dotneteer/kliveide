/**
 * /<lang>/unraveling-z80/: the Z80 book's page in that language. English's is at "/unraveling-z80/" (the
 * address the book prints), so /en/unraveling-z80/ forwards there with a meta refresh, as /en/ does
 * for the landing page.
 */
import Z80BookPage, { z80BookMetadata } from "../../../landing/Z80BookPage";
import { z80BookHref } from "../../../landing/z80-book";
import { themeBootScript } from "../../../landing/ThemeToggle";
import "../../site-header.css";
import "../../../landing/landing.css";
import "../../../landing/book.css";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

type PageProps = Readonly<{ params: Promise<{ lang: string }> }>;

export async function generateMetadata({ params }: PageProps) {
  const { lang } = await params;
  return lang === "en" ? { robots: { index: false } } : z80BookMetadata(lang);
}

export default async function LangZ80Book({ params }: PageProps) {
  const { lang } = await params;
  if (lang === "en") {
    const target = `${basePath}${z80BookHref("en")}`;
    return (
      <>
        <meta httpEquiv="refresh" content={`0; url=${target}`} />
        <link rel="canonical" href={target} />
        <p data-pagefind-ignore="all">
          <a href={target}>Unraveling the Z80 CPU Programming</a>
        </p>
      </>
    );
  }
  return (
    <div className="lp-body" data-pagefind-ignore="all">
      <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      <Z80BookPage lang={lang} />
    </div>
  );
}
