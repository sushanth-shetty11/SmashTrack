import type { AppRoute } from "@/lib/navigation";

/** How deep a route is in the drill-down: 0 = a main tab, 1 = a session or player, 2 = a match or in-session player. */
export function routeDepth(route: AppRoute): number {
  if (route.section === "sessions") {
    if (!route.sessionId) return 0;
    return route.matchView || route.playerViewId ? 2 : 1;
  }
  if (route.section === "players") return route.playerId ? 1 : 0;
  return 0;
}

const TAB_ORDER: Record<string, number> = { dashboard: 0, sessions: 0, players: 1, leaderboard: 2, settlement: 3, matches: 4, settings: 5 };

/**
 * Which way a page should travel: 1 = deeper or to a tab on the right (enters from the right),
 * -1 = back or to a tab on the left (enters from the left), 0 = no direction (fade).
 */
export function routeDirection(previous: AppRoute, next: AppRoute): -1 | 0 | 1 {
  const depthChange = routeDepth(next) - routeDepth(previous);
  if (depthChange !== 0) return depthChange > 0 ? 1 : -1;
  const tabChange = (TAB_ORDER[next.section] ?? 0) - (TAB_ORDER[previous.section] ?? 0);
  return tabChange === 0 ? 0 : tabChange > 0 ? 1 : -1;
}

/** The screen one level up from this route, or null on a main tab. */
export function parentRoute(route: AppRoute): AppRoute | null {
  if (route.section === "players" && route.playerId) return { section: "players", playerId: null };
  if (route.section === "sessions" && route.sessionId) {
    if (route.matchView || route.playerViewId) {
      return { section: "sessions", sessionId: route.sessionId, matchView: null, playerViewId: null };
    }
    return { section: "sessions", sessionId: null, matchView: null, playerViewId: null };
  }
  return null;
}

/** Identity of the page for transitions: changes whenever a different screen is shown. */
export function routeFrameKey(route: AppRoute): string {
  if (route.section === "sessions") {
    const view = route.matchView
      ? route.matchView.mode === "new" ? "match-new" : `match-${route.matchView.matchId}`
      : route.playerViewId ? `player-${route.playerViewId}` : "";
    return `sessions:${route.sessionId ?? ""}:${view}`;
  }
  if (route.section === "players") return `players:${route.playerId ?? ""}`;
  return route.section === "dashboard" ? "sessions:" : route.section;
}
