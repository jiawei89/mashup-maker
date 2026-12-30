import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { Closing, Faq, HeroTool, Points, Section } from "../Layout";
import MashupTool from "./MashupTool";
import { uiStringsFor } from "../../lib/ui-strings";
import type { NativeRouteProps } from "./registry";

// Song Mixer — the "song mixer" tool page. The approved first screen: only
// the h1 sits above the working tool (HeroTool's title); heroText is
// HeroTool's intro, right under the tool, with the two approved CTAs beside
// it. Then the page's sections in content order, the questions, and one
// closing action back to the tool on this page. Every word comes verbatim
// from content/song-mixer.json; this file only decides layout.

type LooseItem = { title?: string; body?: string };
type LooseSection = { id: string; title: string; body?: string; items?: LooseItem[] };
type FaqItem = { question: string; answer: string };
type Cta = { label?: string; href?: string; primary?: boolean };

export default function SongMixerPage({ content, config }: NativeRouteProps) {
  const c = content as {
    h1?: string;
    heroText?: string;
    ctas?: Cta[];
    sections?: LooseSection[];
    faq?: FaqItem[];
  };
  const t = uiStringsFor(config.language || "en");
  const sections = c.sections ?? [];
  const faq = c.faq ?? [];
  const h1 = c.h1 ?? content.title;
  const primary = c.ctas?.find((cta) => cta.primary) ?? c.ctas?.[0];
  const secondary = c.ctas?.find((cta) => cta !== primary);

  return (
    <>
      <SkipLink />
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool
          id="tool"
          title={h1}
          intro={
            <>
              {c.heroText ?? null}
              {primary || secondary ? (
                <div className="ss-closing-action">
                  {primary ? (
                    <a className="ss-primary" href="#tool">
                      {primary.label}
                    </a>
                  ) : null}
                  {secondary ? (
                    <a className="ss-textlink" href={secondary.href ?? "/mashup-songs/"}>
                      {secondary.label}
                    </a>
                  ) : null}
                </div>
              ) : null}
            </>
          }
        >
          <MashupTool strings={t} />
        </HeroTool>

        {sections.map((s) => (
          <Section key={s.id} id={s.id} title={s.title} lead={s.body}>
            {s.items?.length ? <Points items={s.items} /> : null}
          </Section>
        ))}

        {faq.length ? (
          <Section id="song-mixer-questions" title="Song mixer questions">
            <Faq items={faq} />
          </Section>
        ) : null}

        <Closing
          id="blend-now"
          title="Make your first blend"
          line={
            <>
              Need the two songs joined in sequence, one file after the other?{" "}
              <a href="/join-2-mp3-songs-online/">Join 2 MP3 songs online</a>.
            </>
          }
          action={
            <a className="ss-primary" href="#tool">
              {primary?.label ?? "Blend two songs now"}
            </a>
          }
        />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
