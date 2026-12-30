import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { Cards } from "../Layout";
import MashupTool from "./MashupTool";
import { renderCopy } from "./copy";
import { uiStringsFor } from "../../lib/ui-strings";
import type { NativeRouteProps } from "./registry";

// Song Mixer: the tool_adjacent page for the "song mixer" intent — a content
// page in the same family as /how-to-make-a-mashup/: one .ss-page head, then
// .ss-section ss-reading sections, equal-width Cards for the step and tip
// galleries, the kit's .ss-faqlist for the questions. It sells nothing new:
// its working tool is the site's own engine (MashupTool) embedded at "Mix two
// songs right here, in your browser". Every word comes verbatim from the
// frozen copy in content/song-mixer.json; this file only decides layout.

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

export default function SongMixerPage({ content, config }: NativeRouteProps) {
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
  const cta = c.ctas?.[0];

  return (
    <>
      <SkipLink />
      <SiteHeader config={config} />
      <main id="main">
        <div className="ss-page">
          <h1>{h1}</h1>
          {c.heroText ? <p className="ss-doc-intro">{renderCopy(c.heroText)}</p> : null}
          {cta ? (
            <a className="ss-primary ss-closing-cta" href={cta.href ?? "/"}>
              {cta.label}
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
            {s.id === "mix-in-your-browser" ? (
              <div id="tool">
                {/* In-page jump target, the same anchor the guide uses. */}
                <div id="do-it-now" aria-hidden="true" />
                <MashupTool strings={t} />
              </div>
            ) : null}
          </section>
        ))}

        {faq.length ? (
          <section className="ss-section ss-reading" id="song-mixer-questions">
            <FaqList items={faq} />
          </section>
        ) : null}

        <section className="ss-section ss-reading ss-closing">
          <p>
            Need the two songs joined in sequence, one file after the other?{" "}
            <a href="/join-2-mp3-songs-online/">Join 2 MP3 songs online</a>.
          </p>
          {cta ? (
            <a className="ss-primary ss-closing-cta" href={cta.href ?? "/"}>
              {cta.label}
            </a>
          ) : null}
        </section>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
