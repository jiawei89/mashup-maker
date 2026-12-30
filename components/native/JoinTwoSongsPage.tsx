import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { Cards } from "../Layout";
import MashupTool from "./MashupTool";
import { renderCopy } from "./copy";
import { uiStringsFor } from "../../lib/ui-strings";
import type { NativeRouteProps } from "./registry";

// Join 2 MP3 Songs Online: the tool_adjacent page for the "join two mp3
// songs" intent — a content page in the same family as /song-mixer/: one
// .ss-page head, then .ss-section ss-reading sections, equal-width Cards for
// the galleries, the kit's .ss-faqlist for the questions. It sells nothing
// new: its working tool is the site's own engine (MashupTool) embedded right
// after the page explains the two inputs. Every word comes verbatim from the
// frozen copy in content/join-2-mp3-songs-online.json; this file only
// decides layout.

type LooseItem = { title?: string; body?: string };
type LooseSection = { id: string; title: string; body?: string; items?: LooseItem[] };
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

export default function JoinTwoSongsPage({ content, config }: NativeRouteProps) {
  const c = content as {
    h1?: string;
    heroText?: string;
    ctas?: Cta[];
    sections?: LooseSection[];
    faq?: FaqItem[];
  };
  const t = uiStringsFor(config.language || "en");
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
            <a className="ss-secondary ss-closing-cta" href={secondary.href ?? "/mashup-songs/"}>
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
            {s.id === "load-and-detect" ? (
              <div id="tool">
                {/* In-page jump target, the same anchor the guides use. */}
                <div id="do-it-now" aria-hidden="true" />
                <MashupTool strings={t} />
              </div>
            ) : null}
            {s.id === "beyond-joining" ? (
              // The copy's own closing words: "the button below takes you back
              // to the tool on this page" — the jump back to the embedded tool.
              <a className="ss-primary ss-closing-cta" href="#tool">
                Join your two songs
              </a>
            ) : null}
          </section>
        ))}

        {faq.length ? (
          <section className="ss-section ss-reading" id="join-mp3-questions">
            <FaqList items={faq} />
          </section>
        ) : null}

        <section className="ss-section ss-reading ss-closing">
          {primary ? (
            <a className="ss-primary ss-closing-cta" href={primary.href ?? "/"}>
              {primary.label}
            </a>
          ) : null}
        </section>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
