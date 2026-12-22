"use client";

// The site's chrome: skip link, header and footer. Every page renders them.
// The header is the config's own strip: config.nav renders as the visible
// links (aria-current marks the page you are on), the brand paints
// config.brandLogo, and on a phone one menu button opens the panel that
// carries the nav plus every page the footer groups list. The footer renders
// config.footerGroups and config.footerNote. Words the chrome writes come
// from lib/ui-strings; the links arrive as the page's config prop, so no
// client component imports lib/site-config (its type alone is erased at
// build time).

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

import type { SiteConfig } from "../../lib/site-config";

import { uiStringsFor } from "../../lib/ui-strings";
import { AccountArea } from "../AccountArea";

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

export function SiteHeader({ config, currentPath }: { config: SiteConfig; currentPath?: string }) {
  const t = uiStringsFor("en");
  const routed = usePathname();
  const pathname = currentPath ?? routed;
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  const nav: { label: string; href: string }[] = config.nav ?? [];
  // The phone menu: the nav plus every page the footer groups list, deduped.
  const menuLinks: { label: string; href: string }[] = [
    ...nav,
    ...(config.footerGroups ?? [])
      .flatMap((g) => g.links)
      .filter((l) => !nav.some((n) => n.href === l.href)),
  ];
  const brandName = config.brandName ?? "Mashup Maker";
  return (
    <header className="ss-header">
      <div className="ss-header-row">
        <a className="ss-brand" href="/" aria-label={brandName}>
          {config.brandLogo ? (
            <img className="brand-logo" src={config.brandLogo} alt="" width={30} height={30} />
          ) : (
            <BrandMark />
          )}
          <span>{brandName}</span>
        </a>
        <nav className="ss-header-nav" aria-label={t.navMain}>
          {nav.map((l) => (
            <a
              key={l.href}
              href={l.href}
              aria-current={samePage(l.href, pathname) ? "page" : undefined}
            >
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
            {menuLinks.map((l) => (
              <a
                key={l.href}
                href={l.href}
                aria-current={samePage(l.href, pathname) ? "page" : undefined}
              >
                {l.label}
              </a>
            ))}
          </nav>
          <div className="ss-menu-account">
            <AccountArea layout="list" />
          </div>
        </div>
      ) : null}
    </header>
  );
}

export function SiteFooter({ config }: { config: SiteConfig }) {
  return (
    <footer className="ss-footer">
      <div className="ss-footer-inner">
        <div className="ss-footer-groups">
          {(config.footerGroups ?? []).map((g) => (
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
        {config.footerNote || config.contactEmail ? (
          <div className="ss-footer-small">
            {config.footerNote ? <span>{config.footerNote}</span> : null}
            {config.contactEmail ? <a href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a> : null}
          </div>
        ) : null}
      </div>
    </footer>
  );
}
