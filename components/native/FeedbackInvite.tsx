"use client";

// Owner request (conversion check, trust step): after a successful checkout,
// invite the buyer to tell us how it went. Nothing here invents a review, a
// count or a promise: the only thing recorded is which reason the buyer picks
// (the site's own funnel reports offer_feedback + reason_<code>), and written
// feedback goes through the contact page. The card renders only on the first
// load of a checkout success return (/?checkout=completed) — never on reload,
// and never without a purchase.
import { useEffect, useState } from "react";

const REASONS: Array<[string, string]> = [
  ["quality", "The result quality"],
  ["price", "The price"],
  ["feature", "A missing feature"],
  ["privacy", "Privacy"],
  ["once", "I only needed it once"],
];

export function FeedbackInvite() {
  const [visible, setVisible] = useState(false);
  const [answered, setAnswered] = useState<string | null>(null);

  useEffect(() => {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (nav && (nav.type === "reload" || nav.type === "back_forward")) return;
    const returns = new URLSearchParams(window.location.search).getAll("checkout");
    if (returns.length === 1 && returns[0] === "completed") setVisible(true);
  }, []);

  if (!visible) return null;

  return (
    <aside className="ss-feedback-invite" data-shipsite-feedback aria-label="How did your purchase go?">
      {answered ? (
        <p className="ss-feedback-thanks">Thanks — noted. If you want a reply, <a href="/contact/">write to us</a> and we’ll get back to you.</p>
      ) : (
        <>
          <p className="ss-feedback-lead">Your purchase is confirmed. How did it go? Pick what stood out — it shapes what we fix next.</p>
          <div className="ss-feedback-options">
            {REASONS.map(([code, label]) => (
              <button key={code} type="button" data-shipsite-reason={code} onClick={() => setAnswered(code)}>
                {label}
              </button>
            ))}
          </div>
          <p className="ss-feedback-more">
            Rather write it out? <a href="/contact/">Send us a message.</a>
          </p>
        </>
      )}
      <button type="button" className="ss-feedback-dismiss" onClick={() => setVisible(false)}>
        Dismiss
      </button>
    </aside>
  );
}
