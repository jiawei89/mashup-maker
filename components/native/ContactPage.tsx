"use client";

import { useState } from "react";

import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import { renderCopy } from "./copy";

// Contact: the message form is the page's tool and sits where the eye lands;
// "What to write about" sits beside it, "not-helped" below, and the page ends
// back at the mixer. The form posts to the site's own Worker, which stores the
// message and answers whether it was kept.

type LooseItem = { title?: string; body?: string } | string;
type LooseSection = { id: string; title: string; lead?: string; body?: string; items?: LooseItem[] };
type Status = "idle" | "sending" | "sent" | "error";

export default function ContactPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language || "en");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<Status>("idle");

  const sections = ((content as { sections?: LooseSection[] }).sections ?? []) as LooseSection[];
  const write = sections.find((s) => s.id === "write-to-us");
  const notHelped = sections.find((s) => s.id === "not-helped");
  const h1 = (content as { h1?: string }).h1 ?? content.title;
  const cta = (content as { ctas?: { label: string; href: string }[] }).ctas?.[0];

  const statusLine =
    status === "sending"
      ? t.formSending
      : status === "sent"
        ? t.formStored
        : status === "error"
          ? t.formFailed
          : "";

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "sending") return;
    setStatus("sending");
    try {
      const response = await fetch("/api/_site/contact", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, message }),
      });
      if (!response.ok) throw new Error(String(response.status));
      setStatus("sent");
    } catch {
      setStatus("error");
    }
  }

  return (
    <>
      <SkipLink />
      <SiteHeader links={config.nav ?? []} brandName={config.brandName} />
      <main id="main">
        <div className="ss-page">
          <h1>{h1}</h1>
        </div>
        <section className="ss-section">
          <article className="ss-contact-wrap">
            <form className="ss-contact ss-contact-card" data-shipsite-contact onSubmit={submit}>
              <label>
                {t.formEmail}
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <label>
                {t.formMessage}
                <textarea name="message" required value={message} onChange={(e) => setMessage(e.target.value)} />
              </label>
              <button className="ss-primary" type="submit" disabled={status === "sending"} aria-busy={status === "sending"}>
                {status === "sending" ? t.formSending : t.formSubmit}
              </button>
              <p className="ss-contact-status" data-shipsite-status role="status" aria-live="polite">
                {statusLine}
              </p>
            </form>
            <section id="write-to-us">
              <h2>{write?.title}</h2>
              {write?.body ? <p className="ss-lede">{renderCopy(write.body)}</p> : null}
              <ul className="ss-items">
                {(write?.items ?? []).map((item, j) => (
                  <li key={j}>
                    {typeof item === "string" ? (
                      item
                    ) : (
                      <>
                        {item.title ? <strong>{item.title}</strong> : null}
                        {item.body ? <span>{renderCopy(item.body)}</span> : null}
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          </article>
        </section>
        {notHelped ? (
          <section className="ss-section" id="not-helped">
            <h2>{notHelped.title}</h2>
            {notHelped.body ? <p>{renderCopy(notHelped.body)}</p> : null}
          </section>
        ) : null}
        {cta ? (
          <section className="ss-section">
            <a className="ss-primary ss-closing-cta" href={cta.href}>
              {cta.label}
            </a>
          </section>
        ) : null}
      </main>
      <SiteFooter groups={config.footerGroups ?? []} note={config.footerNote} />
    </>
  );
}
