/**
 * /<lang>/unraveling-book-2/: the second Next book's page in that language. English's is at
 * "/unraveling-book-2/", so /en/unraveling-book-2/ forwards there with a meta refresh, as /en/ does for
 * the landing page.
 */
import NextBook2Page, { nextBook2Metadata } from "../../../landing/NextBook2Page";
import { nextBook2FullTitle, nextBook2Href, readNextBook2 } from "../../../landing/next-book-2";
import { themeBootScript } from "../../../landing/ThemeToggle";
import "../../site-header.css";
import "../../../landing/landing.css";
import "../../../landing/book.css";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

type PageProps = Readonly<{ params: Promise<{ lang: string }> }>;

export async function generateMetadata({ params }: PageProps) {
  const { lang } = await params;
  return lang === "en" ? { robots: { index: false } } : nextBook2Metadata(lang);
}

export default async function LangNextBook2({ params }: PageProps) {
  const { lang } = await params;
  if (lang === "en") {
    const target = `${basePath}${nextBook2Href("en")}`;
    return (
      <>
        <meta httpEquiv="refresh" content={`0; url=${target}`} />
        <link rel="canonical" href={target} />
        <p data-pagefind-ignore="all">
          <a href={target}>{nextBook2FullTitle(readNextBook2())}</a>
        </p>
      </>
    );
  }
  return (
    <div className="lp-body" data-pagefind-ignore="all">
      <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      <NextBook2Page lang={lang} />
    </div>
  );
}
