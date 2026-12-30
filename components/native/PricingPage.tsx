import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { renderCopy } from "./copy";
import { SectionTable, type SectionTableShape } from "./SectionBlocks";
import PricingCards, { type PricingCta, type PricingItem } from "./PricingCards";
import { uiStringsFor } from "../../lib/ui-strings";
import type { NativeRouteProps } from "./registry";

// The pricing page, the way the plan drew it: one headline line with the
// billing toggle beside it, the four plan cards (Free, Maker, Studio, Cloud
// Pack — Maker tinted as the recommended one), the paid-checkout fact table,
// the grouped comparison with the Maker column tinted, then billing questions.
// The cards carry the plans section's items; the tables and FAQ keep the
// copy's own order.

type LooseSection = {
  id: string;
  title: string;
  lead?: string;
  body?: string;
  items?: PricingItem[];
  table?: SectionTableShape;
};

export default function PricingPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language || "en");
  const sections = (content.sections ?? []) as LooseSection[];
  const h1 = (content as { h1?: string }).h1 ?? content.title;
  const lede = (content as { heroText?: string }).heroText ?? "";
  const ctas = ((content as { ctas?: PricingCta[] }).ctas ?? []) as PricingCta[];
  const plans = sections.find((s) => s.id === "plans");

  return (
    <>
      <SkipLink />
      <SiteHeader config={config} />
      <main id="main">
        <PricingCards strings={t} h1={h1} lede={lede} items={plans?.items ?? []} ctas={ctas} />

        {sections.map((s) => {
          if (s.id === "plans") {
            // The cards above carry this section's items; the section's own
            // fact table — the paid-checkout record — sits right under them.
            return (
              <section className="ss-section ss-reading" key={s.id} id={s.id}>
                <h2>{s.title}</h2>
                {s.body ? <p className="ss-lede">{renderCopy(s.body)}</p> : null}
                <SectionTable table={s.table} />
              </section>
            );
          }
          if (s.id === "comparison") {
            const table = s.table ? { ...s.table, tintColumn: 3 } : undefined;
            return (
              <section className="ss-section ss-reading" key={s.id} id={s.id}>
                <h2>{s.title}</h2>
                {s.body ? <p className="ss-lede">{renderCopy(s.body)}</p> : null}
                <SectionTable table={table} />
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
              </section>
            );
          }
          return (
            <section className="ss-section ss-reading" key={s.id} id={s.id}>
              <h2>{s.title}</h2>
              {s.body ? <p>{renderCopy(s.body)}</p> : null}
            </section>
          );
        })}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
