import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import type { NativeRouteProps } from "./registry";
import { renderCopy } from "./copy";

// The four policy pages share one template (they were drawn as one: a quiet
// document column under the site chrome). Each route keeps its own page
// component; the words all come from its approved content file.

type LooseItem = { title?: string; body?: string } | string;
type LooseSection = {
  id: string;
  title: string;
  lead?: string;
  body?: string;
  items?: LooseItem[];
  steps?: string[];
};

// Shared renderer: turns [text](href) links and **bold** into real markup,
// keeps everything else verbatim.
export function BodyText({ body }: { body: string }) {
  return <p>{renderCopy(body)}</p>;
}

export function DocSections({ sections }: { sections: LooseSection[] }) {
  return (
    <>
      {sections.map((s) => (
        <section className="ss-section ss-reading ss-doc-section" key={s.id} id={s.id}>
          <h2>{s.title}</h2>
          {s.lead ? <p className="ss-lede">{renderCopy(s.lead)}</p> : null}
          {s.body ? <BodyText body={s.body} /> : null}
          {s.steps?.length ? (
            <ol className="ss-stepsdoc">
              {s.steps.map((step, j) => (
                <li key={j}>{renderCopy(step)}</li>
              ))}
            </ol>
          ) : null}
          {s.items?.length ? (
            <ul className="ss-points">
              {s.items.map((item, j) => (
                <li key={j}>{renderCopy(typeof item === "string" ? item : (item.body ?? item.title ?? ""))}</li>
              ))}
            </ul>
          ) : null}
        </section>
      ))}
    </>
  );
}

export default function LegalDoc({ content, config }: NativeRouteProps) {
  const sections = ((content as { sections?: LooseSection[] }).sections ?? []) as LooseSection[];
  const h1 = (content as { h1?: string }).h1 ?? content.title;
  const intro = (content as { heroText?: string }).heroText ?? "";
  const cta = (content as { ctas?: { label: string; href: string }[] }).ctas?.[0];

  return (
    <>
      <SkipLink />
      <SiteHeader config={config} />
      <main id="main">
        <article className="ss-article">
        <div className="ss-page ss-reading">
          <h1>{h1}</h1>
          {intro ? <p className="ss-doc-intro">{intro}</p> : null}
        </div>
        <DocSections sections={sections} />
        {cta ? (
          <div className="ss-page ss-reading">
            <a className="ss-primary ss-closing-cta" href={cta.href}>
              {cta.label}
            </a>
          </div>
        ) : null}
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
