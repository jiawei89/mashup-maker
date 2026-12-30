import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { ArticleHead, FaqList, Paragraphs, type ArticleCta, type FaqItem } from "./ArticleBlocks";
import { SectionSteps, SectionTable, type SectionStep, type SectionTableShape } from "./SectionBlocks";
import { uiStringsFor } from "../../lib/ui-strings";
import type { NativeRouteProps } from "./registry";

// Mashup songs: the pairing-ideas read. A table of pair shapes (its own
// checked date under it), three questions that judge a pair from the tool's
// own readings, one rule about rights, then the questions. No tool on the
// page — the opening CTA and the closing action hand the reader to the mixer
// on the home page. Every word comes verbatim from
// content/mashup-songs.json.

type LooseSection = {
  id: string;
  title: string;
  body?: string;
  table?: SectionTableShape;
  steps?: SectionStep[];
};

export default function MashupSongsPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language || "en");
  // This component renders content/mashup-songs.json, whose h1 is part of
  // the page's contract, so the cast keeps it required.
  const c = content as {
    h1: string;
    heroText?: string;
    ctas?: ArticleCta[];
    sections?: LooseSection[];
    faq?: FaqItem[];
  };
  const sections = c.sections ?? [];
  const primary = c.ctas?.find((x) => x.primary);
  const h1 = c.h1 ?? content.title;

  return (
    <>
      <SkipLink />
      <SiteHeader config={config} />
      <main id="main">
        <article className="ss-article">
        <ArticleHead h1={h1} heroText={c.heroText ?? ""} ctas={c.ctas} />

        {sections.map((s) => (
          <section className="ss-section ss-reading" key={s.id} id={s.id}>
            <h2>{s.title}</h2>
            <Paragraphs body={s.body} />
            {s.table ? <SectionTable table={s.table} /> : null}
            {s.steps ? <SectionSteps steps={s.steps} /> : null}
          </section>
        ))}

        {c.faq?.length ? (
          <section className="ss-section ss-reading" id="mashup-songs-questions">
            <h2>{t.songsFaqHeading}</h2>
            <FaqList items={c.faq} />
          </section>
        ) : null}

        <section className="ss-section ss-reading ss-closing-act">
          <a className="ss-primary ss-closing-cta" href={primary?.href ?? "/"}>
            {primary?.label ?? "Test a pair now"}
          </a>
        </section>
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
