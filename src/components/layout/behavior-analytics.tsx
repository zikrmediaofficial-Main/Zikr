"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { trackRouteView } from "@/lib/analytics/track";

/**
 * Mounts the first-party analytics layer: one view per route change, with the time spent on
 * the previous route attached when the visitor moves on. Excluded areas (admin, auth, kids,
 * account screens) are dropped inside `trackRouteView`.
 */
export function BehaviorAnalytics() {
  const pathname = usePathname();
  const enteredAt = useRef<number>(0);
  const previousPath = useRef<string | null>(null);

  useEffect(() => {
    const now = Date.now();
    if (previousPath.current && enteredAt.current > 0) {
      const seconds = (now - enteredAt.current) / 1000;
      if (seconds >= 1) trackRouteView(previousPath.current, seconds);
    }
    previousPath.current = pathname;
    enteredAt.current = now;
  }, [pathname]);

  useEffect(() => {
    return () => {
      if (previousPath.current && enteredAt.current > 0) {
        const seconds = (Date.now() - enteredAt.current) / 1000;
        if (seconds >= 1) trackRouteView(previousPath.current, seconds);
      }
    };
  }, []);

  return null;
}
