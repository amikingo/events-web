"use client";

import { useEffect, useRef } from "react";

/**
 * Calls `recheck` when the tab comes back into view or regains focus: the first time always, then at most once every
 * `minGapMs` (30 seconds by default). Public reads share a per-visitor rate limit, so flicking between tabs shouldn't
 * use it up.
 */
export function useRecheckOnFocus(recheck: () => void, minGapMs = 30_000): void {
  const latest = useRef(recheck);
  useEffect(() => {
    latest.current = recheck;
  });

  useEffect(() => {
    // The first return always rechecks (the page may have been loaded seconds before an edit elsewhere); the gap
    // applies only between rechecks.
    let last = 0;
    const onShow = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - last < minGapMs) return;
      last = now;
      latest.current();
    };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", onShow);
    return () => {
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("focus", onShow);
    };
  }, [minGapMs]);
}
