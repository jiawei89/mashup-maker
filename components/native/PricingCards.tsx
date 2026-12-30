"use client";

import { useState } from "react";
import { renderCopy } from "./copy";
import { formatMessage, type UiStrings } from "../../lib/ui-strings";

// The pricing page's first screen: one headline line with the billing toggle
// beside it, then the four plan cards. Both billing variants of a card stay in
// the page's HTML — the toggle only switches which one shows — and every paid
// card's button is its own checkout link, named by the pricing contract's tier
// id (content's cta products "maker-yearly"/"studio-yearly" map onto the
// contract's "maker-annual"/"studio-annual").

export type PricingCta = {
  label?: string;
  href?: string;
  primary?: boolean;
  action?: string;
  product?: string;
};

export type PricingItem = { title?: string; body?: string };

type Props = {
  strings: UiStrings;
  h1: string;
  lede: string;
  items: PricingItem[];
  ctas: PricingCta[];
};

/** content product id → the pricing contract's tier id (what checkout charges). */
const TIER: Record<string, string> = {
  maker: "maker",
  "maker-yearly": "maker-annual",
  studio: "studio",
  "studio-yearly": "studio-annual",
  "cloud-pack": "cloud-pack",
};

/** The regular monthly price a first-period intro replaces (pricing contract, tier "maker"). */
const STRUCK: Record<string, string> = { maker: "$9" };

function checkoutHref(product?: string): string {
  const tier = TIER[product ?? ""] ?? product ?? "";
  return `/api/pay/checkout?plan=${tier}`;
}

function offerId(product?: string): string {
  const tier = TIER[product ?? ""] ?? product ?? "";
  return tier === "maker" ? "maker-intro" : tier;
}

/** "Maker, billed yearly — $7.50/mo" → name "Maker", period "billed yearly",
 * price "$7.50", per "/mo", then-line "" ; "Maker — $4 first month, then $9/mo"
 * → name "Maker", price "$4", then "first month, then $9/mo". */
function titleParts(title = "") {
  const dash = title.indexOf("—");
  const head = (dash >= 0 ? title.slice(0, dash) : title).trim();
  const rest = dash >= 0 ? title.slice(dash + 1).trim() : "";
  const comma = head.indexOf(",");
  const name = comma >= 0 ? head.slice(0, comma).trim() : head;
  const period = comma >= 0 ? head.slice(comma + 1).trim() : "";
  const m = rest.match(/^(\$\d+(?:\.\d+)?)(\/mo)?\s*(.*)$/);
  return {
    name,
    period,
    price: m ? m[1] : "",
    per: m && m[2] ? m[2] : "",
    then: m ? m[3] : rest,
  };
}

function CheckoutLink({ cta, className }: { cta: PricingCta; className: string }) {
  const product = cta.product;
  const href = product ? checkoutHref(product) : cta.href ?? "/";
  return (
    <a
      className={className}
      href={href}
      {...(product
        ? {
            "data-shipsite-checkout": "",
            "data-product": TIER[product] ?? product,
            "data-shipsite-cta": "",
            "data-shipsite-moment": "page",
            "data-shipsite-offer": offerId(product),
          }
        : {})}
    >
      {cta.label}
    </a>
  );
}

function Variant({
  item,
  cta,
  primary,
  struck,
  save,
  hidden,
  strings,
}: {
  item: PricingItem;
  cta: PricingCta;
  primary: boolean;
  struck?: string;
  save?: string;
  hidden?: boolean;
  strings: UiStrings;
}) {
  const { period, price, per, then } = titleParts(item.title);
  return (
    <div className="ss-plan-state" data-billing={period ? "year" : "month"} hidden={hidden}>
      <p className="ss-plan-figure">
        {price ? (
          <>
            <span className="ss-plan-price">{price}</span>
            <span className="ss-plan-per">{per || (period ? "/mo" : "")}</span>
          </>
        ) : null}
        {struck ? <s>{struck}</s> : null}
      </p>
      {then ? <p className="ss-plan-then">{then}</p> : null}
      {period ? <p className="ss-plan-then">{period}</p> : null}
      {item.body ? <div className="ss-plan-body">{renderCopy(item.body)}</div> : null}
      {cta.label ? (
        <CheckoutLink cta={cta} className={primary ? "ss-primary ss-plan-cta" : "ss-secondary ss-plan-cta"} />
      ) : null}
      {save ? <p className="ss-plan-save">{save}</p> : null}
    </div>
  );
}

export default function PricingCards({ strings, h1, lede, items, ctas }: Props) {
  const [yearly, setYearly] = useState(false);
  const free = items[0];
  const makerM = items[1];
  const makerY = items[2];
  const studioM = items[3];
  const studioY = items[4];
  const pack = items[5];
  const ctaFor = (product: string) => ctas.find((c) => c.product === product) ?? {};
  const freeCta = ctas.find((c) => !c.action) ?? {};

  return (
    <div className="ss-pricing">
      <header className="ss-hero ss-hero-pricing">
        <div className="ss-hero-row">
          <h1>{h1}</h1>
          <div className="ss-billing" role="group" aria-label={strings.billingLabel}>
            <button type="button" aria-pressed={!yearly} onClick={() => setYearly(false)}>
              {strings.billingMonthly}
            </button>
            <button type="button" aria-pressed={yearly} onClick={() => setYearly(true)}>
              {strings.billingYearly}
            </button>
          </div>
        </div>
        {lede ? <p className="ss-pricing-lede">{renderCopy(lede)}</p> : null}
      </header>

      <div className="ss-plans">
        <article className="ss-plan" data-plan="free">
          <h3>{titleParts(free?.title).name}</h3>
          <Variant item={free ?? {}} cta={freeCta} primary={false} hidden={false} strings={strings} />
        </article>

        <article className="ss-plan ss-plan-rec" data-plan="maker">
          <div className="ss-plan-top">
            <h3>{titleParts(makerM?.title).name}</h3>
            <span className="ss-plan-badge">{strings.planRecommended}</span>
          </div>
          <Variant
            item={makerM ?? {}}
            cta={ctaFor("maker")}
            primary
            struck={STRUCK.maker}
            hidden={yearly}
            strings={strings}
          />
          <Variant
            item={makerY ?? {}}
            cta={ctaFor("maker-yearly")}
            primary
            hidden={!yearly}
            strings={strings}
            save={formatMessage(strings.planSaveYearly, { usd: "18" })}
          />
        </article>

        <article className="ss-plan" data-plan="studio">
          <h3>{titleParts(studioM?.title).name}</h3>
          <Variant item={studioM ?? {}} cta={ctaFor("studio")} primary={false} hidden={yearly} strings={strings} />
          <Variant
            item={studioY ?? {}}
            cta={ctaFor("studio-yearly")}
            primary={false}
            hidden={!yearly}
            strings={strings}
            save={formatMessage(strings.planSaveYearly, { usd: "38" })}
          />
        </article>

        <article className="ss-plan" data-plan="cloud-pack">
          <h3>{titleParts(pack?.title).name}</h3>
          <Variant
            item={pack ?? {}}
            cta={ctaFor("cloud-pack")}
            primary={false}
            hidden={false}
            strings={strings}
            save={strings.packNoRenew}
          />
        </article>
      </div>
    </div>
  );
}
