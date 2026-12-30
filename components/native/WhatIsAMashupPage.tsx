import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { Cards, Points } from "../Layout";
import { ArticleHead, FaqList, LockFigure, Paragraphs, type ArticleCta, type FaqItem } from "./ArticleBlocks";
import { renderCopy } from "./copy";
import { uiStringsFor } from "../../lib/ui-strings";
import type { NativeRouteProps } from "./registry";

// What is a mashup: the explainer. A long read in the site's system: the
// definition opens on its bold first sentence and the drawn two-track beat
// grid, then why some work, the four techniques as the page's one tone step
// (cards), known examples, the questions, and one action back to the tool.
// Every word comes verbatim from content/what-is-a-mashup.json.

type LooseItem = { title?: string; body?: string };
type LooseSection = { id: string; title: string; body?: string; items?: LooseItem[] };

/** The definition's body, with its first sentence set bold as the comp draws it. */
function DefinitionLead({ body }: { body?: string }) {
  const parts = (body ?? "")
    .split("\n\n")
    .map((p) => p.trim())
    .filter(Boolean);
  if (!parts.length) return null;
  const first = parts[0];
  const cut = first.indexOf(". ");
  const lead = cut > 0 ? first.slice(0, cut + 1) : first;
  const rest = cut > 0 ? first.slice(cut + 1).trimStart() : "";
  return (
    <>
      <p>
        <strong>{renderCopy(lead)}</strong>
        {rest ? <> {renderCopy(rest)}</> : null}
      </p>
      {parts.slice(1).map((p, i) => (
        <p key={i}>{renderCopy(p)}</p>
      ))}
    </>
  );
}

export default function WhatIsAMashupPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language || "en");
  // This component renders content/what-is-a-mashup.json, whose h1 is part
  // of the page's contract, so the cast keeps it required.
  const c = content as {
    h1: string;
    heroText?: string;
    ctas?: ArticleCta[];
    sections?: LooseSection[];
    faq?: FaqItem[];
  };
  const sections = c.sections ?? [];
  const byId = (id: string) => sections.find((s) => s.id === id);
  const definition = byId("definition");
  const why = byId("why-some-work");
  const techniques = byId("techniques");
  const examples = byId("examples");
  const primary = c.ctas?.find((x) => x.primary);
  const h1 = c.h1 ?? content.title;

  return (
    <>
      <SkipLink />
      <SiteHeader config={config} />
      <main id="main">
        <ArticleHead h1={h1} heroText={c.heroText ?? ""} ctas={c.ctas} />

        {definition ? (
          <section className="ss-section ss-reading" id={definition.id}>
            <h2>{definition.title}</h2>
            <DefinitionLead body={definition.body} />
            <LockFigure
              ariaLabel="Diagram of a mashup: a teal vocal waveform laid over an ochre groove waveform on one shared beat grid"
              caption="One song carries the vocal, the other carries the groove: layered on one beat grid, the two read as one record."
            />
          </section>
        ) : null}

        {why ? (
          <section className="ss-section ss-reading" id={why.id}>
            <h2>{why.title}</h2>
            <Paragraphs body={why.body} />
            {why.items?.length ? (
              <Points items={why.items.map((i) => ({ title: i.title ?? "", body: i.body ?? "" }))} />
            ) : null}
          </section>
        ) : null}

        {techniques ? (
          <section className="ss-section ss-reading" id={techniques.id}>
            <h2>{techniques.title}</h2>
            <Paragraphs body={techniques.body} />
            {techniques.items?.length ? (
              <Cards>
                {techniques.items.map((item, j) => (
                  <article className="ss-card-item" key={j}>
                    <h3>{item.title}</h3>
                    <p>{renderCopy(item.body ?? "")}</p>
                  </article>
                ))}
              </Cards>
            ) : null}
          </section>
        ) : null}

        {examples ? (
          <section className="ss-section ss-reading" id={examples.id}>
            <h2>{examples.title}</h2>
            <Paragraphs body={examples.body} />
            {examples.items?.length ? (
              <Points items={examples.items.map((i) => ({ title: i.title ?? "", body: i.body ?? "" }))} />
            ) : null}
          </section>
        ) : null}

        {c.faq?.length ? (
          <section className="ss-section ss-reading" id="mashup-definition-faq">
            <h2>{t.whatIsFaqHeading}</h2>
            <FaqList items={c.faq} />
          </section>
        ) : null}

        <section className="ss-section ss-reading ss-closing-act">
          <a className="ss-primary ss-closing-cta" href={primary?.href ?? "/"}>
            {primary?.label ?? "Try making one now"}
          </a>
        </section>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
