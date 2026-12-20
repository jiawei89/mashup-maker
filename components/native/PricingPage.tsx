"use client";

import { useState } from "react";

import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import { BodyText } from "./LegalDoc";
import { renderCopy } from "./copy";
import type { NativeRouteProps } from "./registry";

// Pricing: one scannable page — the free mixer leads, Pro is the recommended
// pick, the billing toggle switches the subscription cards between monthly and
// yearly, the Separation Pack sits below as its own one-time card. Selling is
// paused this launch, so no card carries a checkout control; the page's one
// action is the approved "Start mixing free" link to the tool.

type LooseItem = { title?: string; body?: string };
type LooseSection = {
  id: string;
  title: string;
  lead?: string;
  body?: string;
  items?: LooseItem[];
};
type LooseTable = {
  caption?: string;
  columns: string[];
  rows: { cells: string[] }[];
};
type FaqItem = { question: string; answer: string };

export default function PricingPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language || "en");
  const [billing, setBilling] = useState<"monthly" | "yearly">("monthly");

  const sections = ((content as { sections?: LooseSection[] }).sections ?? []) as LooseSection[];
  const plans = sections.find((s) => s.id === "plans");
  const compare = sections.find((s) => s.id === "compare");
  const refunds = sections.find((s) => s.id === "refunds");
  const faq = (content as { faq?: FaqItem[] }).faq ?? [];
  const h1 = (content as { h1?: string }).h1 ?? content.title;
  const lede = (content as { heroText?: string }).heroText ?? "";
  const cta = (content as { ctas?: { label: string; href: string }[] }).ctas?.[0];

  const byTitle = new Map((plans?.items ?? []).map((i) => [i.title ?? "", i]));
  const free = byTitle.get("Free");
  const pro = byTitle.get("Pro");
  const proYear = byTitle.get("Pro yearly");
  const studio = byTitle.get("Studio");
  const studioYear = byTitle.get("Studio yearly");
  const pack = byTitle.get("Separation Pack");
  const yearly = billing === "yearly";
  const table = (compare as { table?: LooseTable } | undefined)?.table;

  return (
    <>
      <SkipLink />
      <SiteHeader links={config.nav ?? []} brandName={config.brandName} />
      <main id="main">
        <div className="ss-page ss-pricing-head">
          <h1>{h1}</h1>
          {lede ? <p className="ss-doc-intro">{renderCopy(lede)}</p> : null}
          {cta ? (
            <a className="ss-primary ss-closing-cta" href={cta.href}>
              {cta.label}
            </a>
          ) : null}
          <div className="ss-billing">
            <div className="seg" role="group" aria-label={t.billingLabel}>
              <button type="button" aria-pressed={!yearly} onClick={() => setBilling("monthly")}>
                {t.billingMonthly}
              </button>
              <button type="button" aria-pressed={yearly} onClick={() => setBilling("yearly")}>
                {t.billingYearly}
              </button>
            </div>
          </div>
        </div>

        <section className="ss-section" id="plans">
          <h2>{plans?.title ?? "Plans"}</h2>
          {plans?.body ? <p className="ss-lede">{renderCopy(plans.body)}</p> : null}
          <div className="ss-plans">
            <article className="ss-plan">
              <h3>{free?.title}</h3>
              <div className="ss-plan-price">
                <span className="num">$0</span>
              </div>
              <p>{renderCopy(free?.body ?? "")}</p>
            </article>
            <article className="ss-plan is-recommended">
              <h3>
                {pro?.title} <span className="ss-plan-badge">{t.planRecommended}</span>
              </h3>
              {yearly ? (
                <>
                  <div className="ss-plan-price">
                    <span className="num">$7.50</span>
                    <span className="per">a month · billed $90 yearly</span>
                  </div>
                  <p>{renderCopy(proYear?.body ?? "")}</p>
                </>
              ) : (
                <>
                  <div className="ss-plan-price">
                    <span className="num">$2</span>
                    <span className="per">first month</span>
                  </div>
                  <p>{renderCopy(pro?.body ?? "")}</p>
                </>
              )}
            </article>
            <article className="ss-plan">
              <h3>{studio?.title}</h3>
              {yearly ? (
                <>
                  <div className="ss-plan-price">
                    <span className="num">$20</span>
                    <span className="per">a month · billed $240 yearly</span>
                  </div>
                  <p>{renderCopy(studioYear?.body ?? "")}</p>
                </>
              ) : (
                <>
                  <div className="ss-plan-price">
                    <span className="num">$24</span>
                    <span className="per">a month</span>
                  </div>
                  <p>{renderCopy(studio?.body ?? "")}</p>
                </>
              )}
            </article>
          </div>
          {pack ? (
            <article className="ss-plan ss-pack">
              <div>
                <h3>{pack.title}</h3>
                <div className="ss-plan-price">
                  <span className="num">$8</span>
                  <span className="per">one-time purchase</span>
                </div>
              </div>
              <p>{renderCopy(pack.body ?? "")}</p>
            </article>
          ) : null}
        </section>

        {compare ? (
          <section className="ss-section" id="compare">
            <h2>{compare.title}</h2>
            {compare.body ? <p className="ss-lede">{renderCopy(compare.body)}</p> : null}
            {table ? (
              <div className="ss-scroll">
                <table className="ss-table">
                  {table.caption ? <caption>{table.caption}</caption> : null}
                  <thead>
                    <tr>
                      <th scope="col">
                        <span className="ss-visually-hidden">{t.planFeatureCol}</span>
                      </th>
                      {table.columns.map((c) => (
                        <th scope="col" key={c}>
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {table.rows.map((row, i) => (
                      <tr key={i}>
                        <th scope="row">{row.cells[0]}</th>
                        <td>{row.cells[1]}</td>
                        <td>{row.cells[2]}</td>
                        <td>{row.cells[3]}</td>
                        <td>{i === 0 ? "10 once" : "–"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </section>
        ) : null}

        {refunds ? (
          <section className="ss-section" id="refunds">
            <h2>{refunds.title}</h2>
            {refunds.body ? <BodyText body={refunds.body} /> : null}
          </section>
        ) : null}

        {faq.length ? (
          <section className="ss-section">
            <h2>{t.faqHeading}</h2>
            <div className="ss-faqlist ss-faqlist-plain">
              {faq.map((f) => (
                <details key={f.question}>
                  <summary>{f.question}</summary>
                  <p>{renderCopy(f.answer ?? "")}</p>
                </details>
              ))}
            </div>
          </section>
        ) : null}
      </main>
      <SiteFooter groups={config.footerGroups ?? []} note={config.footerNote} />
    </>
  );
}
