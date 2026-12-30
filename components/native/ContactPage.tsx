"use client";

import { useState } from "react";

import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import { ArticleHead, Paragraphs } from "./ArticleBlocks";
import { renderCopy } from "./copy";

// Contact: the message form is the page's tool and sits where the eye lands,
// directly under the opening; "What to include" sits beside it on a desktop
// and above it on a phone; "What this site cannot help with" follows below.
// The form posts to the site's own Worker, which stores the message in its
// D1 table and answers whether it was kept.

type LooseItem = { title?: string; body?: string };
type LooseSection = { id: string; title: string; body?: string; items?: LooseItem[] };
type Status = "idle" | "sending" | "sent" | "error";
type ContactContent = {
  title: string;
  h1?: string;
  heroText?: string;
  ctas?: { label: string; href: string; primary?: boolean }[];
  sections?: LooseSection[];
};

export default function ContactPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language || "en");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<Status>("idle");

  const c = content as ContactContent;
  const sections = c.sections ?? [];
  const write = sections.find((s) => s.id === "what-to-write");
  const notHelped = sections.find((s) => s.id === "what-we-cannot-help-with");
  const h1 = c.h1 ?? c.title;

  const statusLine =
    status === "sending"
      ? t.formSending
      : status === "sent"
        ? t.formStored.replace("{email}", email)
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
      <SiteHeader config={config} />
      <main id="main">
        <article className="ss-article">
        <ArticleHead h1={h1} heroText={c.heroText ?? ""} ctas={c.ctas} />
        <section className="ss-section">
          <div className="ss-contact-wrap">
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
            <aside className="ss-contact-aside" id="what-to-write">
              <h2>{write?.title}</h2>
              {write?.body ? <Paragraphs body={write.body} /> : null}
              <ul className="ss-points">
                {(write?.items ?? []).map((item, j) => (
                  <li key={j}>
                    {item.title ? <strong>{item.title}</strong> : null}
                    {item.body ? <span>{renderCopy(item.body)}</span> : null}
                  </li>
                ))}
              </ul>
            </aside>
          </div>
        </section>
        {notHelped ? (
          <section className="ss-section ss-reading" id="what-we-cannot-help-with">
            <h2>{notHelped.title}</h2>
            <Paragraphs body={notHelped.body} />
          </section>
        ) : null}
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
