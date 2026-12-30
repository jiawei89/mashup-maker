import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { Points } from "../Layout";
import { ArticleHead, FaqList, Paragraphs, type ArticleCta, type FaqItem } from "./ArticleBlocks";
import { SectionSteps, type SectionStep } from "./SectionBlocks";
import { uiStringsFor } from "../../lib/ui-strings";
import type { NativeRouteProps } from "./registry";

// How to make a mashup: the guide. The plan is explicit that this page is a
// read, not a second copy of the tool — its job is the method, and it hands
// the reader to the tool on the home page (the primary CTA, then the closing
// action). Composition: opening → what you need → six steps → what separates
// a rough mix from a good one → where the free tool ends → FAQ → one action.
// Every word comes verbatim from content/how-to-make-a-mashup.json.

type LooseItem = { title?: string; body?: string };
type LooseSection = { id: string; title: string; body?: string; items?: LooseItem[]; steps?: SectionStep[] };

export default function HowToMakeAMashupPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language || "en");
  // This component renders content/how-to-make-a-mashup.json, whose h1 is
  // part of the page's contract, so the cast keeps it required.
  const c = content as {
    h1: string;
    heroText?: string;
    ctas?: ArticleCta[];
    sections?: LooseSection[];
    faq?: FaqItem[];
  };
  const sections = c.sections ?? [];
  const byId = (id: string) => sections.find((s) => s.id === id);
  const need = byId("what-you-need");
  const steps = byId("steps");
  const good = byId("make-it-sound-good");
  const limits = byId("limits");
  const primary = c.ctas?.find((x) => x.primary);
  const h1 = c.h1 ?? content.title;

  return (
    <>
      <SkipLink />
      <SiteHeader config={config} />
      <main id="main">
        <article className="ss-article">
        <ArticleHead h1={h1} heroText={c.heroText ?? ""} ctas={c.ctas} />

        {need ? (
          <section className="ss-section ss-reading" id={need.id}>
            <h2>{need.title}</h2>
            <Paragraphs body={need.body} />
            {need.items?.length ? (
              <Points items={need.items.map((i) => ({ title: i.title ?? "", body: i.body ?? "" }))} />
            ) : null}
          </section>
        ) : null}

        {steps ? (
          <section className="ss-section ss-reading" id={steps.id}>
            <h2>{steps.title}</h2>
            <Paragraphs body={steps.body} />
            <SectionSteps steps={steps.steps} />
          </section>
        ) : null}

        {good ? (
          <section className="ss-section ss-reading" id={good.id}>
            <h2>{good.title}</h2>
            <Paragraphs body={good.body} />
            {good.items?.length ? (
              <Points items={good.items.map((i) => ({ title: i.title ?? "", body: i.body ?? "" }))} />
            ) : null}
            <figure className="ss-figure">
              <picture>
                <source
                  type="image/avif"
                  srcSet="/images/derived/mashup-dancefloor.w480.avif 480w, /images/derived/mashup-dancefloor.w960.avif 960w, /images/derived/mashup-dancefloor.w1440.avif 1440w"
                  sizes="(min-width: 760px) 720px, calc(100vw - 40px)"
                />
                <source
                  type="image/webp"
                  srcSet="/images/derived/mashup-dancefloor.w480.webp 480w, /images/derived/mashup-dancefloor.w960.webp 960w, /images/derived/mashup-dancefloor.w1440.webp 1440w"
                  sizes="(min-width: 760px) 720px, calc(100vw - 40px)"
                />
                <img
                  src="/images/mashup-dancefloor.png"
                  alt="A hand riding a fader on a DJ mixer, channel meters lit beside it"
                  width={1880}
                  height={1254}
                  loading="lazy"
                />
              </picture>
              <figcaption>
                Riding a fader until one song leads — the same judgement as “Give one song the lead” above.
              </figcaption>
            </figure>
          </section>
        ) : null}

        {limits ? (
          <section className="ss-section ss-reading" id={limits.id}>
            <h2>{limits.title}</h2>
            <Paragraphs body={limits.body} />
          </section>
        ) : null}

        {c.faq?.length ? (
          <section className="ss-section ss-reading" id="mashup-questions">
            <h2>{t.howToFaqHeading}</h2>
            <FaqList items={c.faq} />
          </section>
        ) : null}

        <section className="ss-section ss-reading ss-closing-act">
          <a className="ss-primary ss-closing-cta" href={primary?.href ?? "/"}>
            {primary?.label ?? "Make a mashup now"}
          </a>
        </section>
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
