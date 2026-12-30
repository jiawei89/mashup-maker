import { renderCopy } from "./copy";

/**
 * Blocks shared by the site's article pages (what-is, how-to, mashup-songs).
 * The opening is the kit's prose hero (`.ss-page-head`); the figures are drawn
 * from the tool's own material — the two-track beat-lock grid.
 */

export type ArticleCta = { label: string; href: string; primary?: boolean };
export type FaqItem = { question: string; answer: string };

/** An article page's opening: h1, lede, and the page's approved links (one primary, the rest a quiet text link). */
export function ArticleHead({ h1, heroText, ctas }: { h1: string; heroText: string; ctas?: ArticleCta[] }) {
  const primary = ctas?.find((c) => c.primary);
  const secondary = ctas?.find((c) => !c.primary);
  return (
    <div className="ss-container ss-arthead">
      <div className="ss-page-head">
        <h1>{h1}</h1>
        <p className="ss-lede">{renderCopy(heroText)}</p>
        {primary || secondary ? (
          <p className="ss-ctarow">
            {primary ? (
              <a className="ss-primary" href={primary.href}>
                {primary.label}
              </a>
            ) : null}
            {secondary ? (
              <a className="ss-textlink" href={secondary.href}>
                {secondary.label}
              </a>
            ) : null}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** A section's body copy: blank-line-separated paragraphs of frozen copy, verbatim. */
export function Paragraphs({ body, className }: { body?: string; className?: string }) {
  const parts = (body ?? "")
    .split("\n\n")
    .map((p) => p.trim())
    .filter(Boolean);
  if (!parts.length) return null;
  return (
    <>
      {parts.map((p, i) => (
        <p key={i} className={className}>
          {renderCopy(p)}
        </p>
      ))}
    </>
  );
}

/** The site's one FAQ style: rows that open to their answer. */
export function FaqList({ items }: { items: readonly FaqItem[] }) {
  if (!items.length) return null;
  return (
    <div className="ss-faqlist">
      {items.map((f) => (
        <details key={f.question}>
          <summary>{f.question}</summary>
          <p>{renderCopy(f.answer)}</p>
        </details>
      ))}
    </div>
  );
}

const VOCAL = [34, 50, 38, 56, 44, 52, 36, 60, 42, 54, 38, 58, 46, 38, 54, 40, 52, 36, 58, 42, 50, 38, 54, 36];
const GROOVE = [26, 40, 30, 48, 34, 44, 28, 52, 36, 46, 32, 50, 38, 30, 46, 34, 44, 28, 50, 36, 42, 32, 46, 30];

function Lane({ y, heights, color }: { y: number; heights: number[]; color: string }) {
  return (
    <g>
      {heights.map((h, i) => (
        <rect key={i} x={20 + i * 28} y={y - h} width={10} height={h * 2} rx={4} fill={color} opacity={i % 4 === 0 ? 1 : 0.72} />
      ))}
    </g>
  );
}

/** The mashup, drawn: one song's vocal over the other's groove, locked to one beat grid. */
export function LockFigure({ ariaLabel, caption }: { ariaLabel: string; caption: string }) {
  return (
    <figure className="ss-figure" role="img" aria-label={ariaLabel}>
      <svg className="ss-wave" viewBox="0 0 720 210" aria-hidden="true" focusable="false">
        {[0, 4, 8, 12, 16, 20].map((i) => (
          <line key={i} x1={25 + i * 28} x2={25 + i * 28} y1={34} y2={178} stroke="#C9D6CE" strokeWidth={2} />
        ))}
        <text x={20} y={24} fontSize={14} fontWeight={700} fill="#0E6B5C">
          VOCAL
        </text>
        <Lane y={70} heights={VOCAL} color="#0E6B5C" />
        <text x={20} y={200} fontSize={14} fontWeight={700} fill="#875C08">
          GROOVE
        </text>
        <Lane y={160} heights={GROOVE} color="#A87614" />
      </svg>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}
