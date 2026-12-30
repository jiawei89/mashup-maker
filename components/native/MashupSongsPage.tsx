import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { Cards } from "../Layout";
import FitChecker from "./FitChecker";
import { SectionSteps, type SectionStep } from "./SectionBlocks";
import { renderCopy } from "./copy";
import type { NativeRouteProps } from "./registry";

// Mashup Songs: the guide page for the "mashup songs" intent — which song
// pairs work, well-known pairings, and a fit checker for the reader's own
// pair. A reading page in the same family as /how-to-make-a-mashup/: one
// .ss-page head, then .ss-section ss-reading sections, equal-width Cards for
// the galleries, the kit's .ss-faqlist for the questions, and the site's own
// detection engine embedded at "Check a pair before you blend it". Every
// word comes verbatim from the frozen copy in content/mashup-songs.json;
// this file only decides how it is laid out.

type LooseItem = { title?: string; body?: string };
type LooseSection = { id: string; title: string; body?: string; items?: LooseItem[]; steps?: SectionStep[] };
type FaqItem = { question: string; answer: string };
type Cta = { label?: string; href?: string; primary?: boolean };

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

export default function MashupSongsPage({ content, config }: NativeRouteProps) {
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
            {s.steps ? <SectionSteps steps={s.steps} /> : null}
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
            {s.id === "check-fit" ? (
              <div id="tool">
                {/* In-page jump target, the same anchor the guide and the mixer use. */}
                <div id="do-it-now" aria-hidden="true" />
                <FitChecker />
              </div>
            ) : null}
          </section>
        ))}

        {faq.length ? (
          <section className="ss-section ss-reading" id="mashup-songs-questions">
            <h2>Questions people ask about mashup songs</h2>
            <FaqList items={faq} />
          </section>
        ) : null}

        <section className="ss-section ss-reading ss-closing">
          <p className="ss-lede">Nothing to install: check the pair, then hear it click.</p>
          <p>
            Want the two songs one after the other instead of blended?{" "}
            <a href="/join-2-mp3-songs-online/">Join 2 MP3 songs online</a> on its own page.
          </p>
          <a className="ss-primary ss-closing-cta" href={primary?.href ?? "/"}>
            {primary?.label ?? "Open the song mixer"}
          </a>
        </section>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
