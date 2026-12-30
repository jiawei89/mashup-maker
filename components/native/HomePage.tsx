import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import MashupTool from "./MashupTool";
import { renderCopy } from "./copy";
import { SectionTable, type SectionTableShape } from "./SectionBlocks";
import { FeedbackInvite } from "./FeedbackInvite";
import { uiStringsFor } from "../../lib/ui-strings";
import type { NativeRouteProps } from "./registry";

// The home page, composed the way the design approved it: the first screen is
// one compact headline line and the alignment deck, then a single lede line
// under the tool. Below, each section takes the shape its job needs — steps
// as numbered prose, pairs as two wide cards, limits as a quiet fact strip,
// the action block ending back at the deck — while the sections keep the
// copy's own order, so the Studio can reorder them without touching code.

type LooseItem = { title?: string; body?: string };

type LooseSection = {
  id: string;
  title: string;
  lead?: string;
  body?: string;
  items?: LooseItem[];
  steps?: LooseItem[];
  table?: SectionTableShape;
};

export default function HomePage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language || "en");
  const sections = (content.sections ?? []) as LooseSection[];
  const h1 = (content as { h1?: string }).h1 ?? content.title;
  const lede = (content as { heroText?: string }).heroText ?? "";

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
            <MashupTool strings={t} />
          </div>
          {lede ? (
            <div className="ss-hero-intro">
              <p>{renderCopy(lede)}</p>
            </div>
          ) : null}
        </section>

        {sections.map((s) => {
          if (s.id === "pairing") {
            // Two wide pair-shape cards, each carrying two of the items.
            const items = s.items ?? [];
            const pairs: LooseItem[][] = [];
            for (let k = 0; k < items.length; k += 2) pairs.push(items.slice(k, k + 2));
            return (
              <section className="ss-section ss-reading" key={s.id} id={s.id}>
                <h2>{s.title}</h2>
                {s.body ? <p className="ss-lede">{renderCopy(s.body)}</p> : null}
                <div className="ss-paircards">
                  {pairs.map((pair, k) => (
                    <div className="ss-paircard" key={k}>
                      {pair.map((item) => (
                        <div key={item.title}>
                          <h3>{item.title}</h3>
                          <p>{renderCopy(item.body ?? "")}</p>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </section>
            );
          }
          if (s.id === "limits") {
            // The quiet fact strip: what the page will not do — no counters.
            return (
              <section className="ss-section ss-reading" key={s.id} id={s.id}>
                <h2>{s.title}</h2>
                {s.body ? <p className="ss-lede">{renderCopy(s.body)}</p> : null}
                <div className="ss-strip">
                  <ul className="ss-facts">
                    {(s.items ?? []).map((item) => (
                      <li key={item.title}>
                        <strong>{item.title}</strong>
                        <span>{renderCopy(item.body ?? "")}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            );
          }
          if (s.id === "make-yours") {
            // The action block: one teal button with the tool's own verb,
            // linking back to the deck at #tool.
            const step = s.steps?.[0];
            return (
              <section className="ss-section ss-closing" key={s.id} id={s.id}>
                <h2>{s.title}</h2>
                {s.body ? <p className="ss-lede">{renderCopy(s.body)}</p> : null}
                <a className="ss-primary ss-closing-cta" href="#tool">
                  {step?.title ?? t.closingCta}
                </a>
                {step?.body ? <p className="ss-small">{renderCopy(step.body)}</p> : null}
              </section>
            );
          }
          if (s.id === "faq") {
            return (
              <section className="ss-section ss-reading" key={s.id} id={s.id}>
                <h2>{s.title}</h2>
                {s.body ? <p className="ss-lede">{renderCopy(s.body)}</p> : null}
                <div className="ss-faqlist">
                  {(s.items ?? []).map((item) => (
                    <details key={item.title}>
                      <summary>{item.title}</summary>
                      <p>{renderCopy(item.body ?? "")}</p>
                    </details>
                  ))}
                </div>
                <p className="ss-small ss-backtool">
                  {t.closingLine} <a href="#tool">{t.closingCta}</a>
                </p>
              </section>
            );
          }
          // Any section without a home-specific shape: the plain reading form.
          return (
            <section className="ss-section ss-reading" key={s.id} id={s.id}>
              <h2>{s.title}</h2>
              {s.lead ? <p className="ss-lede">{renderCopy(s.lead)}</p> : null}
              {s.body ? <p>{renderCopy(s.body)}</p> : null}
              {s.table ? <SectionTable table={s.table} /> : null}
              {s.steps?.length ? (
                <ol className="ss-stepsdoc">
                  {s.steps.map((step, j) => (
                    <li key={j}>
                      <strong>{step.title}</strong> {renderCopy(step.body ?? "")}
                    </li>
                  ))}
                </ol>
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
            </section>
          );
        })}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
