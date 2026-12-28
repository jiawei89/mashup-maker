"use client";

import { useEffect, useState, type FormEvent } from "react";

import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import { BodyText } from "./LegalDoc";
import { renderCopy } from "./copy";
import type { NativeRouteProps } from "./registry";

// Pricing: one scannable page — the free mixer leads, Pro is the recommended
// pick, the Creator Pack sits below as its own one-time card. Each paid
// column lists its billing sizes as rows (data-shipsite-plan-option); the
// column's one buy button follows the selected row's checkout link
// (/api/pay/checkout?plan=<tier id>). After hydration /api/pay/status gates
// the links: while selling is not ready they are marked aria-disabled +
// data-sales-off.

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

// A guest who paid on another device names the email they paid with; the
// Worker matches it against its own completed orders server-side and returns
// a signed-in session. Nothing is granted from a return URL.
function RestorePurchase({ t }: { t: ReturnType<typeof uiStringsFor> }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (state === "sending") return;
    setState("sending");
    fetch("/api/pay/restore", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email }),
    })
      .then(async (r) => {
        const d = (await r.json().catch(() => ({}))) as { ok?: boolean };
        setState(r.ok && d.ok ? "done" : "error");
      })
      .catch(() => setState("error"));
  };
  return (
    <form className="ss-manage ss-restore" onSubmit={submit}>
      <label htmlFor="restore-email">{t.restoreLabel}</label>
      <p>{t.restoreHint}</p>
      <input
        id="restore-email"
        type="email"
        required
        placeholder={t.restorePlaceholder}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <button type="submit" className="ss-secondary" data-shipsite-restore-purchase="true" disabled={state === "sending"}>
        {state === "sending" ? t.restoreSending : t.restoreAction}
      </button>
      {state === "done" ? <p role="status">{t.restoreDone}</p> : null}
      {state === "error" ? <p role="alert">{t.restoreError}</p> : null}
    </form>
  );
}

export default function PricingPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language || "en");
  const [billing, setBilling] = useState<"monthly" | "yearly">("monthly");
  // Selling gate: null until /api/pay/status answers, false while selling is
  // not ready, true once checkout is allowed.
  const [salesReady, setSalesReady] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/pay/status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => {
        if (live) setSalesReady(Boolean(s?.ready));
      })
      .catch(() => {
        if (live) setSalesReady(false);
      });
    return () => {
      live = false;
    };
  }, []);

  const sections = ((content as { sections?: LooseSection[] }).sections ?? []) as LooseSection[];
  const plans = sections.find((s) => s.id === "plans");
  const compare = sections.find((s) => s.id === "comparison");
  const trust = sections.find((s) => s.id === "trust");
  const faqSection = sections.find((s) => s.id === "faq");
  const faq = (content as { faq?: FaqItem[] }).faq ?? [];
  const h1 = (content as { h1?: string }).h1 ?? content.title;
  const lede = (content as { heroText?: string }).heroText ?? "";
  const cta = (content as { ctas?: { label: string; href: string }[] }).ctas?.[0];

  // content/pricing.json item titles are "Free – the mixer, at $0",
  // "Pro – for anyone separating tracks regularly", "Pro yearly – best value"
  // and "Creator Pack – for one project": match them by prefix.
  const items = plans?.items ?? [];
  const free = items.find((i) => (i.title ?? "").startsWith("Free"));
  const pro = items.find((i) => (i.title ?? "").startsWith("Pro "));
  const proYear = items.find((i) => (i.title ?? "").startsWith("Pro yearly"));
  const pack = items.find((i) => (i.title ?? "").startsWith("Creator Pack"));
  const yearly = billing === "yearly";
  const table = (compare as { table?: LooseTable } | undefined)?.table;

  return (
    <>
      <SkipLink />
      <SiteHeader config={config} />
      <main id="main">
        <div className="ss-page ss-pricing-head">
          <h1>{h1}</h1>
          {lede ? <p className="ss-doc-intro">{renderCopy(lede)}</p> : null}
          {cta ? (
            <a className="ss-primary ss-closing-cta" href={cta.href}>
              {cta.label}
            </a>
          ) : null}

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
              {/* Each billing size is its own row; the buy button follows the selected row. */}
              <div className="ss-plan-options" role="radiogroup" aria-label={t.billingLabel}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={!yearly}
                  className={`ss-plan-option${yearly ? "" : " is-selected"}`}
                  data-shipsite-plan-option
                  data-product="pro"
                  onClick={() => setBilling("monthly")}
                >
                  <span className="ss-option-size">10 separations a month</span>
                  <span className="ss-option-price">$1 first month, then $9 a month</span>
                  <span className="ss-option-unit">$0.90 a separation</span>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={yearly}
                  className={`ss-plan-option${yearly ? " is-selected" : ""}`}
                  data-shipsite-plan-option
                  data-product="pro-annual"
                  onClick={() => setBilling("yearly")}
                >
                  <span className="ss-option-size">10 separations a month</span>
                  <span className="ss-option-price">$7.50 a month · billed $90 yearly</span>
                  <span className="ss-option-unit">Save 17% — monthly would be $108</span>
                </button>
              </div>
              <p>{renderCopy((yearly ? proYear : pro)?.body ?? "")}</p>
              <a
                className="ss-plan-cta"
                href={yearly ? "/api/pay/checkout?plan=pro-annual" : "/api/pay/checkout?plan=pro"}
                data-shipsite-checkout="true"
                data-shipsite-cta="true"
                data-shipsite-moment="pricing"
                data-product={yearly ? "pro-annual" : "pro"}
                data-shipsite-offer={yearly ? "pro-annual" : "pro-intro"}
                aria-disabled={salesReady === false ? true : undefined}
                data-sales-off={salesReady === false ? true : undefined}
              >
                {yearly ? "Start Pro yearly — $90 a year" : "Start Pro — $1 first month"}
              </a>
              <p className="ss-plan-terms">
                {yearly
                  ? "$90 billed yearly · cancel anytime · 14-day money-back"
                  : "$9/month after the first month, first month $1 · cancel anytime · 14-day money-back"}
              </p>
            </article>
          </div>
          {pack ? (
            <article className="ss-plan ss-pack">
              <h3>{pack.title}</h3>
              <div className="ss-plan-options">
                <div
                  className="ss-plan-option is-selected"
                  role="radio"
                  aria-checked="true"
                  data-shipsite-plan-option
                  data-product="creator-pack"
                data-shipsite-offer="creator-pack"
                >
                  <span className="ss-option-size">5 separations, never expire</span>
                  <span className="ss-option-price">$15 one-time purchase</span>
                  <span className="ss-option-unit">$3.00 a separation</span>
                </div>
              </div>
              <p>{renderCopy(pack.body ?? "")}</p>
              <a
                className="ss-plan-cta"
                href="/api/pay/checkout?plan=creator-pack"
                data-shipsite-checkout="true"
                data-shipsite-cta="true"
                data-shipsite-moment="pricing"
                data-product="creator-pack"
                aria-disabled={salesReady === false ? true : undefined}
                data-sales-off={salesReady === false ? true : undefined}
              >
                Buy the Creator Pack — $15
              </a>
              <p className="ss-plan-terms">One-time purchase · 14-day money-back</p>
            </article>
          ) : null}
          <p className="ss-lede ss-manage">
            Already subscribed?{" "}
            <a href="/api/pay/portal" data-shipsite-billing-portal="true">
              Manage subscription
            </a>{" "}
            — cancel, change your plan or update your card in your payment provider's billing portal.
          </p>
          <RestorePurchase t={t} />
        </section>

        {compare ? (
          <section className="ss-section" id="comparison">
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
                        {row.cells.map((cell, ci) =>
                          ci === 0 ? (
                            <th key={ci} scope="row">{renderCopy(cell)}</th>
                          ) : (
                            <td key={ci}>{renderCopy(cell)}</td>
                          ),
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </section>
        ) : null}

        {trust ? (
          <section className="ss-section ss-reading" id="trust">
            <h2>{trust.title}</h2>
            {trust.body ? <BodyText body={trust.body} /> : null}
          </section>
        ) : null}

        {faq.length ? (
          <section className="ss-section ss-reading" id="faq">
            <h2>{faqSection?.title ?? t.faqHeading}</h2>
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
      <SiteFooter config={config} />
    </>
  );
}
