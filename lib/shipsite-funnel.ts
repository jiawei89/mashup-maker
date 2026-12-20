// The selling funnel's one delegate. Platform-owned shape: the build may rewrite
// this file from FUNNEL_RUNTIME_SOURCE; it must keep this contract. It reports
// paywall_shown and cta_click from the data-shipsite-paywall / data-shipsite-cta
// marks; the first install on a page wins.

export const eventAliases: Readonly<Record<string, string>> = {
  download: "export",
  paywall: "paywall_shown",
  paywall_shown_wait: "paywall_shown",
  paywall_shown_result: "paywall_shown",
  paywall_shown_export: "paywall_shown",
  paywall_shown_limit: "paywall_shown",
  upgrade_click: "cta_click",
  buy_click: "cta_click",
  checkout_click: "cta_click",
};

type Tracker = (name: string, props: Record<string, string | number | boolean>) => void;

const REF_PARAM = "ref";
const REF_RE = /^[0-9a-f]{16}$/;

function readRef(): string {
  try {
    const value = new URLSearchParams(window.location.search).get(REF_PARAM) ?? "";
    return REF_RE.test(value) ? value : "";
  } catch {
    return "";
  }
}

function markValue(el: Element, name: string): string {
  const value = el.getAttribute(name);
  return typeof value === "string" ? value.slice(0, 40) : "";
}

export function installShipsiteFunnel(track: Tracker, mayReport?: () => boolean): unknown {
  const w = window as unknown as { __shipsiteFunnel?: { ref: string; refresh?: () => void } };
  if (w.__shipsiteFunnel) return w.__shipsiteFunnel;
  const funnel: { ref: string; refresh?: () => void } = { ref: readRef() };
  funnel.refresh = () => {
    funnel.ref = readRef();
    decorate();
  };
  const allowed = () => (mayReport ? mayReport() : true);
  const shown = new WeakSet<Element>();

  function decorate() {
    // The checkout links carry the funnel reference so the Worker can join
    // cta_click to checkout_started (only a 16-hex ref is ever attached).
    if (!funnel.ref) return;
    document.querySelectorAll<HTMLAnchorElement>("a[data-shipsite-checkout]").forEach((a) => {
      const href = a.getAttribute("href") ?? "";
      if (!href.startsWith("/") || /[?&]ref=[0-9a-f]{16}/.test(href)) return;
      a.setAttribute("href", href + (href.includes("?") ? "&" : "?") + "ref=" + funnel.ref);
    });
  }

  function scan() {
    if (!allowed()) return;
    document.querySelectorAll<HTMLElement>("[data-shipsite-paywall]").forEach((el) => {
      if (shown.has(el)) return;
      const rect = el.getBoundingClientRect();
      if (rect.width < 8 || rect.height < 8 || rect.bottom < 0 || rect.top > window.innerHeight) return;
      shown.add(el);
      track("paywall_shown", {
        moment: markValue(el, "data-shipsite-moment"),
        offer: markValue(el, "data-shipsite-offer"),
        variant: markValue(el, "data-variant"),
        experiment: markValue(el, "data-experiment"),
      });
    });
  }

  document.addEventListener(
    "click",
    (e) => {
      const el = e.target instanceof Element ? e.target.closest("[data-shipsite-cta]") : null;
      if (!el || !allowed()) return;
      track("cta_click", {
        moment: markValue(el, "data-shipsite-moment"),
        offer: markValue(el, "data-shipsite-offer"),
        product: markValue(el, "data-product"),
        ref: funnel.ref,
      });
    },
    true,
  );

  const observer = typeof MutationObserver === "function" ? new MutationObserver(() => scan()) : null;
  observer?.observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener("scroll", scan, { passive: true });
  window.addEventListener("load", () => {
    scan();
    decorate();
  });
  scan();
  decorate();
  w.__shipsiteFunnel = funnel;
  return funnel;
}
