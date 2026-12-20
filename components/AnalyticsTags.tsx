"use client";

// The owner's analytics tags (lib/site-config.json, key analyticsTags).
// Renders nothing: the tags are <head> bootstrap scripts, appended in an
// effect on the production build only (the preview and dev never measure).
// Each vendor's bootstrap is ordinary code in this effect, never script
// text, and every URL in this file is one of the vendor loaders below.
// The measurement hosts these load from are already allowed by the Worker's
// CSP (withMeasurementHosts in worker.mjs).
import { useEffect } from "react";
import { siteConfig } from "@/lib/site-config";

type AnalyticsTags = {
  ga4?: string;
  gtm?: string;
  clarity?: string;
  cloudflare?: string;
  plausible?: { src?: string; domain?: string };
};

// React can run an effect twice (strict mode, remounts); each tag is appended
// once per page load, keyed on the head.
const appended = new Set<string>();

export default function AnalyticsTags() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;
    const tags = siteConfig.analyticsTags as AnalyticsTags | undefined;
    if (!tags || typeof tags !== "object") return;
    const head = document.head;
    const w = window as unknown as Record<string, unknown>;

    const once = (key: string, make: () => HTMLScriptElement | null) => {
      if (appended.has(key)) return;
      appended.add(key);
      if (head.querySelector(`script[data-shipsite-analytics="${key}"]`)) return;
      const script = make();
      if (!script) return;
      script.setAttribute("data-shipsite-analytics", key);
      head.appendChild(script);
    };

    const loader = (src: string, defer = false) => {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      if (defer) script.defer = true;
      return script;
    };

    // Google Analytics 4 (gtag.js).
    const ga4 = typeof tags.ga4 === "string" ? tags.ga4.trim() : "";
    if (ga4) {
      once("ga4", () => {
        const layer = (w.dataLayer = w.dataLayer || []) as unknown[];
        const gtag = function (...args: unknown[]) {
          (w.dataLayer as unknown[]).push(args);
        };
        w.gtag = gtag;
        gtag("js", new Date());
        gtag("config", ga4);
        return loader(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4)}`);
      });
    }

    // Google Tag Manager.
    const gtm = typeof tags.gtm === "string" ? tags.gtm.trim() : "";
    if (gtm) {
      once("gtm", () => {
        const layer = (w.dataLayer = w.dataLayer || []) as unknown[];
        layer.push({ "gtm.start": Date.now(), event: "gtm.js" });
        return loader(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtm)}`);
      });
    }

    // Microsoft Clarity.
    const clarity = typeof tags.clarity === "string" ? tags.clarity.trim() : "";
    if (clarity) {
      once("clarity", () => {
        type ClarityFn = ((...args: unknown[]) => void) & { q?: unknown[] };
        const existing = w.clarity as ClarityFn | undefined;
        const clarityFn: ClarityFn =
          existing ||
          ((...args: unknown[]) => {
            clarityFn.q = clarityFn.q || [];
            clarityFn.q.push(args);
          });
        w.clarity = clarityFn;
        return loader(`https://www.clarity.ms/tag/${encodeURIComponent(clarity)}`);
      });
    }

    // Cloudflare Web Analytics.
    const cloudflare = typeof tags.cloudflare === "string" ? tags.cloudflare.trim() : "";
    if (cloudflare) {
      once("cloudflare", () => {
        const script = loader("https://static.cloudflareinsights.com/beacon.min.js");
        script.setAttribute("data-cf-beacon", JSON.stringify({ token: cloudflare }));
        return script;
      });
    }

    // Plausible. The src is read from the config, never written here.
    const plausible = tags.plausible;
    if (plausible && typeof plausible.src === "string" && plausible.src) {
      once("plausible", () => {
        try {
          if (new URL(plausible.src as string).protocol !== "https:") return null;
        } catch {
          return null; // skip invalid URLs
        }
        const script = loader(plausible.src as string, true);
        if (plausible.domain) script.setAttribute("data-domain", plausible.domain);
        return script;
      });
    }
  }, []);

  return null;
}
