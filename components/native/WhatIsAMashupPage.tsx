import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { renderCopy } from "./copy";
import { LockFigure } from "./HowToMakeAMashupPage";
import { Cards } from "../Layout";
import { SectionSteps, SectionTable, type SectionStep, type SectionTableShape } from "./SectionBlocks";
import type { NativeRouteProps } from "./registry";

// What is a mashup: the P2 definition page for "what is a mashup". A reading
// page in the same family as /how-to-make-a-mashup/ — one .ss-page head, then
// .ss-section ss-reading sections, the site's drawn two-track figure and the
// kit's .ss-faqlist. Every word comes verbatim from the frozen copy in
// content/what-is-a-mashup.json; this file only decides how it is laid out.

type LooseItem = { title?: string; body?: string };
type FaqItem = { question: string; answer: string };
type Cta = { label?: string; href?: string; primary?: boolean };
type LooseSection = {
  id: string;
  title: string;
  body?: string;
  items?: LooseItem[];
  table?: SectionTableShape;
  steps?: SectionStep[];
};

/** Frozen copy separates its paragraphs with blank lines. */
function paragraphs(body: string | undefined): string[] {
  return (body ?? "")
    .split("\n\n")
    .map((p) => p.trim())
    .filter(Boolean);
}

function FaqList({ items }: { items: FaqItem[] }) {
  return (
    <div className="ss-faqlist">
      {items.map((f) => (
        <details key={f.question}>
          <summary>{f.question}</summary>
          <p>{renderCopy(f.answer)}</p>
        </details>
      ))}
    </div>
  );
}

export default function WhatIsAMashupPage({ content, config }: NativeRouteProps) {
  const c = content as {
    h1?: string;
    heroText?: string;
    ctas?: Cta[];
    sections?: LooseSection[];
    faq?: FaqItem[];
  };
  const sections = c.sections ?? [];
  const faq = c.faq ?? [];
  const h1 = c.h1 ?? content.title;
  const primary = c.ctas?.find((cta) => cta.primary) ?? c.ctas?.[0];
  const secondary = c.ctas?.find((cta) => cta !== primary);

  return (
    <>
      <SkipLink />
      <SiteHeader config={config} />
      <main id="main">
        <div className="ss-page">
          <h1>{h1}</h1>
          {c.heroText ? <p className="ss-doc-intro">{renderCopy(c.heroText)}</p> : null}
          {primary ? (
            <a className="ss-primary ss-closing-cta" href={primary.href ?? "/"}>
              {primary.label}
            </a>
          ) : null}
          {secondary ? (
            <a className="ss-secondary ss-closing-cta" href={secondary.href ?? "/how-to-make-a-mashup/"}>
              {secondary.label}
            </a>
          ) : null}
        </div>

        {sections.map((s) => (
          <section className="ss-section ss-reading" key={s.id} id={s.id}>
            <h2>{s.title}</h2>
            {paragraphs(s.body).map((p, i) => (
              <p key={i}>{renderCopy(p)}</p>
            ))}
            {s.items?.length ? (
              <Cards>
                {s.items.map((item, j) => (
                  <article className="ss-card-item" key={j}>
                    <h3>{item.title}</h3>
                    <p>{renderCopy(item.body ?? "")}</p>
                  </article>
                ))}
              </Cards>
            ) : null}
            {s.table ? <SectionTable table={s.table} /> : null}
            {s.steps ? <SectionSteps steps={s.steps} /> : null}
            {s.id === "mashup-music-definition" ? (
              <LockFigure
                ariaLabel="Diagram of a mashup: a teal vocal waveform laid over an ochre groove waveform on one shared beat grid"
                caption="One song carries the vocal, the other carries the groove: layered on one beat grid, the two read as one record."
              />
            ) : null}
          </section>
        ))}

        {faq.length ? (
          <section className="ss-section ss-reading" id="mashup-definition-faq">
            <h2>Questions people ask about mashups</h2>
            <FaqList items={faq} />
          </section>
        ) : null}

        <section className="ss-section ss-reading ss-closing">
          <p className="ss-lede">No software to install: choose your two songs and hear them click.</p>
          <a className="ss-primary ss-closing-cta" href={primary?.href ?? "/"}>
            {primary?.label ?? "Make a mashup now"}
          </a>
        </section>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
