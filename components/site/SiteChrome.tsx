"use client";

// The site's chrome: skip link, header and footer. Every page renders them.
// The words the chrome writes come from lib/ui-strings; the links, groups and
// the note arrive as plain props from the server page, so no client component
// imports lib/site-config.

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { AccountArea } from "../AccountArea";
import { uiStringsFor } from "../../lib/ui-strings";

export type ChromeLink = { label: string; href: string };
export type ChromeGroup = { title: string; links: ChromeLink[] };

/** The off-screen link keyboard visitors land on first. */
export function SkipLink() {
  const t = uiStringsFor("en");
  return (
    <a className="ss-skip" href="#main">
      {t.skipToContent}
    </a>
  );
}

/** The brand mark: two waveforms, the second offset — the mashup itself. */
function BrandMark() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <rect width="64" height="64" rx="14" fill="#0E6B5C" />
      <path
        d="M14 38 L22 38 L26 26 L32 44 L38 30 L44 38 L50 38"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M14 47 L28 47 L32 41 L36 47 L50 47"
        fill="none"
        stroke="#A87614"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const samePage = (href: string, pathname: string | null) => {
  if (!pathname) return false;
  const base = href.replace(/\/+$/, "") || "/";
  if (base === "/") return pathname === "/";
  return pathname === base || pathname.startsWith(base + "/");
};

export function SiteHeader({ links, brandName }: { links: ChromeLink[]; brandName?: string }) {
  const t = uiStringsFor("en");
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  const all: ChromeLink[] = [
    ...links.filter((l) => l.href !== "/"),
    { label: t.navContact, href: "/contact/" },
  ];
  return (
    <header className="ss-header">
      <div className="ss-header-row">
        <a className="ss-brand" href="/" aria-label={brandName ?? "Mashup Maker"}>
          <BrandMark />
          <span>{brandName ?? "Mashup Maker"}</span>
        </a>
        <nav className="ss-header-nav" aria-label="Main">
          {all.map((l) => (
            <a key={l.href} href={l.href} aria-current={samePage(l.href, pathname) ? "page" : undefined}>
              {l.label}
            </a>
          ))}
        </nav>
        <div className="ss-header-actions">
          <AccountArea />
          <button
            type="button"
            className="ss-menu"
            aria-expanded={open}
            aria-controls="ss-mobile-menu"
            onClick={() => setOpen((v) => !v)}
          >
            {t.menu}
          </button>
        </div>
      </div>
      {open ? (
        <div id="ss-mobile-menu" className="ss-menu-panel">
          <nav aria-label={t.menu}>
            {all.map((l) => (
              <a key={l.href} href={l.href} aria-current={samePage(l.href, pathname) ? "page" : undefined}>
                {l.label}
              </a>
            ))}
          </nav>
          <AccountArea layout="list" />
        </div>
      ) : null}
    </header>
  );
}

export function SiteFooter({ groups, note }: { groups: ChromeGroup[]; note?: string | null }) {
  return (
    <footer className="ss-footer">
      <div className="ss-footer-inner">
        <div className="ss-footer-groups">
          {groups.map((g) => (
            <div key={g.title}>
              <h3>{g.title}</h3>
              <ul>
                {g.links.map((l) => (
                  <li key={l.href + l.label}>
                    <a href={l.href}>{l.label}</a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        {note ? <div className="ss-footer-small">{note}</div> : null}
      </div>
    </footer>
  );
}
