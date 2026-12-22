import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import MashupTool from "./MashupTool";
import { LockFigure } from "./HowToMakeAMashupPage";
import { renderCopy } from "./copy";
import { FeedbackInvite } from "./FeedbackInvite";
import { uiStringsFor } from "../../lib/ui-strings";
import type { NativeRouteProps } from "./registry";

// The home page: the first screen is the comp the design approved — one
// compact headline line, then the alignment deck filling the screen, one lede
// line under it. The sections below follow the copy's own order.

type FaqItem = { question: string; answer: string };
type LooseItem = { title?: string; body?: string };
type LooseTable = { caption?: string; head: string[]; rows: string[][] };
type LooseFigure = { kind: "lock" | "faders"; caption: string };
type LooseSection = {
  id: string;
  title: string;
  lead?: string;
  body?: string;
  items?: LooseItem[];
  steps?: LooseItem[];
  table?: LooseTable;
  figure?: LooseFigure;
};

// Two per-track volume faders, drawn in code (teal / ochre — the palette's
// two accents), beside "listen and adjust".
function FadersFigure({ caption }: { caption: string }) {
  return (
    <figure
      className="ss-figure"
      role="img"
      aria-label="Diagram of two per-track volume faders, one teal and one ochre, each with a handle part-way along its track"
    >
      <svg className="ss-wave" viewBox="0 0 720 170" aria-hidden="true" focusable="false">
        <text x={20} y={30} fontSize={13} fontWeight={700} fill="#0E6B5C">TRACK 1</text>
        <line x1={20} y1={62} x2={700} y2={62} stroke="#C7D2CB" strokeWidth={6} strokeLinecap="round" />
        <rect x={430} y={44} width={18} height={36} rx={6} fill="#0E6B5C" />
        <text x={20} y={110} fontSize={13} fontWeight={700} fill="#A87614">TRACK 2</text>
        <line x1={20} y1={142} x2={700} y2={142} stroke="#C7D2CB" strokeWidth={6} strokeLinecap="round" />
        <rect x={250} y={124} width={18} height={36} rx={6} fill="#A87614" />
      </svg>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

export default function HomePage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language || "en");
  const sections = (content.sections ?? []) as LooseSection[];
  const faq = (content as { faq?: FaqItem[] }).faq ?? [];
  const h1 = (content as { h1?: string }).h1 ?? content.title;
  const lede = (content as { heroText?: string }).heroText ?? "";
  const lastUpdated = (content as { lastUpdated?: string }).lastUpdated ?? "";
  const last = sections.length - 1;

  return (
    <>
      <SkipLink />
      <SiteHeader config={config} />
      <main id="main">
        <FeedbackInvite />
        <section className="ss-hero">
          <div className="ss-hero-head">
            <h1>{h1}</h1>
          </div>
          <div className="ss-hero-tool" id="tool">
            <MashupTool strings={t} pricingHref="/pricing/" />
          </div>
          {lede ? (
            <div className="ss-hero-intro">
              <p>{renderCopy(lede)}</p>
            </div>
          ) : null}
        </section>

        {sections.map((s, i) => (
          <section className="ss-section ss-reading" key={s.id} id={s.id}>
            <h2>{s.title}</h2>
            {s.lead ? <p className="ss-lede">{renderCopy(s.lead)}</p> : null}
            {s.body ? <p>{renderCopy(s.body)}</p> : null}
            {s.table ? (
              <div className="ss-scroll">
                <table className="ss-table">
                  {s.table.caption ? <caption>{s.table.caption}</caption> : null}
                  <thead>
                    <tr>{s.table.head.map((h, i) => <th key={i} scope="col">{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {s.table.rows.map((row, ri) => (
                      <tr key={ri}>
                        {row.map((cell, ci) =>
                          ci === 0 ? <th key={ci} scope="row">{cell}</th> : <td key={ci}>{renderCopy(cell)}</td>,
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {s.steps?.length ? (
              <ol className="ss-stepsdoc">
                {s.steps.map((step, j) => (
                  <li key={j}>
                    <strong>{step.title}</strong> {renderCopy(step.body ?? "")}
                  </li>
                ))}
              </ol>
            ) : null}
            {s.steps?.length ? (
              <p>
                Each of these steps is explained in detail in the beginner guide,{" "}
                <a href="/how-to-make-a-mashup/">how to make a mashup</a>.
              </p>
            ) : null}
            {s.items?.length ? (
              <ul className="ss-points">
                {s.items.map((item, j) => (
                  <li key={j}>
                    <strong>{item.title}</strong> {renderCopy(item.body ?? "")}
                  </li>
                ))}
              </ul>
            ) : null}
            {s.figure?.kind === "lock" ? (
              <LockFigure ariaLabel={s.figure.caption} caption={s.figure.caption} />
            ) : null}
            {s.figure?.kind === "faders" ? <FadersFigure caption={s.figure.caption} /> : null}
          </section>
        ))}

        {faq.length ? (
          <section className="ss-section ss-reading">
            <h2>{t.faqHeading}</h2>
            <div className="ss-faqlist">
              {faq.map((f) => (
                <details key={f.question}>
                  <summary>{f.question}</summary>
                  <p>{renderCopy(f.answer)}</p>
                </details>
              ))}
            </div>
          </section>
        ) : null}

        <section className="ss-section ss-reading ss-closing">
          <p className="ss-lede">{t.closingLine}</p>
          <a className="ss-primary ss-closing-cta" href="#tool">
            ⇄ {t.closingCta}
          </a>
          {lastUpdated ? (
            <p className="ss-small">Last updated: {lastUpdated}</p>
          ) : null}
        </section>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
