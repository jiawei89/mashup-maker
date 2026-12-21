import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import MashupTool from "./MashupTool";
import { renderCopy } from "./copy";
import { uiStringsFor } from "../../lib/ui-strings";
import type { NativeRouteProps } from "./registry";

// The home page: the first screen is the comp the design approved — one
// compact headline line, then the alignment deck filling the screen, one lede
// line under it. The sections below follow the copy's own order.

type FaqItem = { question: string; answer: string };
type LooseItem = { title?: string; body?: string };
type LooseSection = {
  id: string;
  title: string;
  lead?: string;
  body?: string;
  items?: LooseItem[];
  steps?: LooseItem[];
};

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
