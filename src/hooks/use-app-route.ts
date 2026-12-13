"use client";

import { useEffect, useState } from "react";
import { formatAppPath, parseAppRoute, type AppRoute } from "@/lib/navigation";
import { routeDirection } from "@/lib/route-motion";

/**
 * The current route, which way the page should travel to reach it, and a function to navigate.
 * Keeps the browser history in step (push or replace) and follows back/forward buttons.
 * `onNavigate` runs on every route change, e.g. to clear a search box.
 */
export function useAppRoute(initialRoute: AppRoute | undefined, onNavigate: () => void) {
  const [route, setRoute] = useState<AppRoute>(
    () => initialRoute ?? { section: "sessions", sessionId: null, matchView: null, playerViewId: null },
  );
  // Direction is worked out while rendering so the incoming page already knows which way to slide.
  // The screen this one was opened from, when that was a different section (e.g. a player log opened from Ranks).
  // Back returns there instead of to the screen's own parent.
  const [origin, setOrigin] = useState<AppRoute | null>(null);
  const [previousRoute, setPreviousRoute] = useState(route);
  const [pageDirection, setPageDirection] = useState<-1 | 0 | 1>(0);
  if (route !== previousRoute) {
    setPreviousRoute(route);
    setPageDirection(routeDirection(previousRoute, route));
  }

  useEffect(() => {
    const syncFromLocation = () => {
      setRoute(parseAppRoute(window.location.pathname));
      setOrigin(null);
      onNavigate();
    };
    window.addEventListener("popstate", syncFromLocation);
    return () => window.removeEventListener("popstate", syncFromLocation);
    // onNavigate is a stable state setter wrapper in the caller; re-subscribing on every render is not needed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function commitRoute(
    nextRoute: AppRoute,
    historyMode: "push" | "replace" = "push",
    options?: { rememberOrigin?: boolean },
  ) {
    // Only a push can be undone with the browser's own back step, so only a push keeps an origin.
    setOrigin(options?.rememberOrigin && historyMode === "push" && nextRoute.section !== route.section ? route : null);
    setRoute(nextRoute);
    onNavigate();
    if (typeof window === "undefined") return;
    window.scrollTo({ top: 0, behavior: "instant" });
    const nextPath = formatAppPath(nextRoute);
    if (window.location.pathname !== nextPath) {
      if (historyMode === "replace") {
        window.history.replaceState(null, "", nextPath);
      } else {
        window.history.pushState(null, "", nextPath);
      }
    }
  }

  /** Step back to where this screen was opened from, if known; otherwise to `fallback`. */
  function goBack(fallback: AppRoute | null) {
    if (origin && typeof window !== "undefined") {
      window.history.back();
      return;
    }
    if (fallback) commitRoute(fallback, "replace");
  }

  return { route, pageDirection, commitRoute, goBack };
}
