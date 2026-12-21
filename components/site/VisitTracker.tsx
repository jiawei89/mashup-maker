"use client";

import { useEffect } from "react";
import { recordVisit } from "@/lib/site-visit";

/** Site-owned: reports the funnel's 来访 (visit) step — one "visit" event per
 * page_view session. Rendered from the root layout, so every page carries it. */
export default function VisitTracker() {
  useEffect(() => {
    recordVisit();
  }, []);
  return null;
}
