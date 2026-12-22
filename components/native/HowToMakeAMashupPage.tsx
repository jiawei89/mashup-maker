import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { Cards } from "../Layout";
import MashupTool from "./MashupTool";
import { renderCopy } from "./copy";
import { uiStringsFor } from "../../lib/ui-strings";
import type { NativeRouteProps } from "./registry";

// How to make a mashup: the beginner guide, and the page that answers
// "what is a mashup". A reading page in the same family as /pricing/ — one
// .ss-page head, then .ss-section ss-reading sections. The long step
// sections break into Cards galleries (the kit's equal-width cards), the
// site's drawn two-track figure and the kit's .ss-scroll tables, so no
// screen is a wall of prose — and the guide's own checked example pair is
// loaded straight into the embedded tool at "Try the example pair".

type LooseItem = { title?: string; body?: string };
type LooseTable = { headers: string[]; rows: string[][] };
type LooseSection = {
  id: string;
  title: string;
  body?: string;
  items?: LooseItem[];
  table?: LooseTable;
};
type FaqItem = { question: string; answer: string };
type Cta = { label?: string; href?: string };

/** Frozen copy separates its paragraphs with blank lines. */
function paragraphs(body: string | undefined): string[] {
  return (body ?? "")
    .split("\n\n")
    .map((p) => p.trim())
    .filter(Boolean);
}

// The site's signature drawn element: two tracks on one beat grid
// (teal vocal, ochre groove — the palette's two accents).
const VOCAL = [18, 30, 22, 40, 26, 34, 20, 44, 28, 36, 24, 42, 30, 22, 38, 26, 34, 20, 40, 28, 32, 24, 36, 22];
const GROOVE = [26, 40, 30, 48, 34, 44, 28, 52, 36, 46, 32, 50, 38, 30, 46, 34, 44, 28, 50, 36, 42, 32, 46, 30];

function Lane({ y, heights, color }: { y: number; heights: number[]; color: string }) {
  return (
    <g>
      {heights.map((h, i) => (
        <rect key={i} x={20 + i * 28} y={y - h} width={10} height={h * 2} rx={4} fill={color} opacity={i % 4 === 0 ? 1 : 0.72} />
      ))}
    </g>
  );
}

export function LockFigure({ ariaLabel, caption }: { ariaLabel: string; caption: string }) {
  return (
    <figure className="ss-figure" role="img" aria-label={ariaLabel}>
      <svg className="ss-wave" viewBox="0 0 720 210" aria-hidden="true" focusable="false">
        {[0, 4, 8, 12, 16, 20].map((i) => (
          <line key={i} x1={25 + i * 28} x2={25 + i * 28} y1={34} y2={178} stroke="#C9D6CE" strokeWidth={2} />
        ))}
        <text x={20} y={24} fontSize={13} fontWeight={700} fill="#0E6B5C">VOCAL</text>
        <Lane y={70} heights={VOCAL} color="#0E6B5C" />
        <text x={20} y={200} fontSize={13} fontWeight={700} fill="#A87614">GROOVE</text>
        <Lane y={160} heights={GROOVE} color="#A87614" />
      </svg>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

function FaqList({ items, renderCopyFn }: { items: FaqItem[]; renderCopyFn: (s: string) => React.ReactNode }) {
  return (
    <div className="ss-faqlist">
      {items.map((f) => (
        <details key={f.question}>
          <summary>{f.question}</summary>
          <p>{renderCopyFn(f.answer)}</p>
        </details>
      ))}
    </div>
  );
}

export default function HowToMakeAMashupPage({ content, config }: NativeRouteProps) {
  const c = content as {
    h1?: string;
    heroText?: string;
    ctas?: Cta[];
    sections?: LooseSection[];
    faq?: FaqItem[];
    genreFaq?: FaqItem[];
    pickFaq?: FaqItem[];
    lastUpdated?: string;
  };
  const t = uiStringsFor(config.language || "en");
  const sections = c.sections ?? [];
  const faq = c.faq ?? [];
  const genreFaq = c.genreFaq ?? [];
  const pickFaq = c.pickFaq ?? [];
  const h1 = c.h1 ?? content.title;
  const cta = c.ctas?.[0];

  return (
    <>
      <SkipLink />
      <SiteHeader config={config} />
      <main id="main">
        <div className="ss-page">
          <h1>{h1}</h1>
          {c.lastUpdated ? <p className="ss-small">Last updated: {c.lastUpdated}</p> : null}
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
            {s.id === "what-a-mashup-is" ? (
              <LockFigure
                ariaLabel="Diagram of a mashup: a teal vocal waveform laid over an ochre groove waveform on one shared beat grid"
                caption="One song carries the vocal, the other carries the groove: layered on one beat grid, the two read as one record."
              />
            ) : null}
            {s.id === "align-beats" ? (
              <LockFigure
                ariaLabel="Diagram of beat locking: a teal vocal waveform and an ochre groove waveform whose beat lines run through both tracks"
                caption="When the tempos match, every beat of the vocal lands on a beat of the groove — the grid runs through both tracks."
              />
            ) : null}
            {s.table ? (
              <div className="ss-scroll">
                <table className="ss-table">
                  <thead>
                    <tr>{s.table.headers.map((h, i) => <th key={i} scope="col">{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {s.table.rows.map((row, ri) => (
                      <tr key={ri}>
                        {row.map((cell, ci) =>
                          ci === 0 ? <th key={ci} scope="row">{renderCopy(cell)}</th> : <td key={ci}>{renderCopy(cell)}</td>,
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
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
            {s.id === "try-the-example-pair" ? (
              <div id="tool">
                {/* In-page jump target for "do it now" links. */}
                <div id="do-it-now" aria-hidden="true" />
                <MashupTool strings={t} pricingHref="/pricing/" />
              </div>
            ) : null}
            {s.id === "mashup-questions" && genreFaq.length ? <FaqList items={genreFaq} renderCopyFn={renderCopy} /> : null}
            {s.id === "making-questions" && faq.length ? <FaqList items={faq} renderCopyFn={renderCopy} /> : null}
            {s.id === "pick-questions" && pickFaq.length ? <FaqList items={pickFaq} renderCopyFn={renderCopy} /> : null}
          </section>
        ))}

        <section className="ss-section ss-reading ss-closing">
          <p className="ss-lede">No software to install: choose your two songs and hear them click.</p>
          <a className="ss-primary ss-closing-cta" href={cta?.href ?? "/"}>
            ⇄ {cta?.label ?? "Start mixing free"}
          </a>
        </section>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
