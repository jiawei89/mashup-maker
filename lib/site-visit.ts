// The site's own record of a session's first page view (the funnel's 来访
// step). Site-owned on purpose: the platform's event kit files are rewritten
// every build, so this module only uses their stable contract — track() from
// lib/shipsite-events — which already decides privacy (Do Not Track, Global
// Privacy Control, consent) and marks automated browsers probe: 1 so the
// record never counts them.
import { track } from "./shipsite-events";

// The kit's session window (30 minutes of idle starts a new visit).
const IDLE_MS = 30 * 60 * 1000;
const KEY_SID = "site_visit_sid"; // { id, at }: the site's own session, refreshed on every page view
const KEY_DONE = "site_visit_reported"; // the session id already counted

function newId(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/** Report "visit" once per page_view session. Call from a site-owned
 * component that every page mounts; safe to call on every page load. */
export function recordVisit(): void {
  if (typeof window === "undefined") return;
  try {
    const w = window as typeof window & { __siteVisitCounted?: boolean };
    // The kit's own session id when consent mode wrote one; otherwise the
    // site's idle-window session covers aggregate mode, which has no id.
    let sid = "";
    try {
      sid = String((JSON.parse(sessionStorage.getItem("shipsite_sid") ?? "null") as { id?: unknown } | null)?.id ?? "");
    } catch {
      sid = "";
    }
    if (!sid) {
      try {
        const kept = JSON.parse(sessionStorage.getItem(KEY_SID) ?? "null") as { id?: unknown; at?: unknown } | null;
        const keptId = typeof kept?.id === "string" ? kept.id : "";
        sid = typeof kept?.at === "number" && Date.now() - kept.at < IDLE_MS && keptId ? keptId : newId();
        sessionStorage.setItem(KEY_SID, JSON.stringify({ id: sid, at: Date.now() }));
      } catch {
        // Storage unavailable: once per page load, still privacy-checked.
        if (w.__siteVisitCounted) return;
        w.__siteVisitCounted = true;
        track("visit");
        return;
      }
    }
    if (sessionStorage.getItem(KEY_DONE) === sid) return;
    sessionStorage.setItem(KEY_DONE, sid);
    track("visit");
  } catch {
    // The visit step never breaks the page.
  }
}
