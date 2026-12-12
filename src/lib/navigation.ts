import type { Section } from "@/components/ui-primitives";

export type SessionMatchRouteView =
  | null
  | { mode: "new" }
  | { mode: "match"; matchId: string };

export type AppRoute =
  | { section: Exclude<Section, "sessions" | "players"> }
  | {
    section: "players";
    playerId: string | null;
  }
  | {
    section: "sessions";
    sessionId: string | null;
    matchView: SessionMatchRouteView;
    playerViewId: string | null;
  };

/** Parses browser/request pathname segments into an explicit application route. */
export function parseAppRoute(pathname: string): AppRoute {
  const segments = pathname.split("/").filter(Boolean);
  const head = segments[0]?.toLowerCase();

  if (!head || head === "sessions") {
    const sessionId = head === "sessions" && segments[1] ? decodeURIComponent(segments[1]) : null;
    if (!sessionId) {
      return { section: "sessions", sessionId: null, matchView: null, playerViewId: null };
    }
    if (segments[2] === "matches" && segments[3]) {
      const matchTarget = decodeURIComponent(segments[3]);
      return {
        section: "sessions",
        sessionId,
        matchView: matchTarget === "new" ? { mode: "new" } : { mode: "match", matchId: matchTarget },
        playerViewId: null,
      };
    }
    if (segments[2] === "players" && segments[3]) {
      return {
        section: "sessions",
        sessionId,
        matchView: null,
        playerViewId: decodeURIComponent(segments[3]),
      };
    }
    return { section: "sessions", sessionId, matchView: null, playerViewId: null };
  }

  if (head === "players") {
    return {
      section: "players",
      playerId: segments[1] ? decodeURIComponent(segments[1]) : null,
    };
  }
  if (head === "settle" || head === "settlement") {
    return { section: "settlement" };
  }
  if (head === "leaderboard") {
    return { section: "leaderboard" };
  }
  if (head === "matches") {
    return { section: "matches" };
  }
  if (head === "settings") {
    return { section: "settings" };
  }
  return { section: "sessions", sessionId: null, matchView: null, playerViewId: null };
}

/** Converts an application route back into its canonical browser URL path. */
export function formatAppPath(route: AppRoute): string {
  switch (route.section) {
    case "dashboard":
      return "/";
    case "players":
      return route.playerId ? `/players/${encodeURIComponent(route.playerId)}` : "/players";
    case "settlement":
      return "/settle";
    case "leaderboard":
      return "/leaderboard";
    case "matches":
      return "/matches";
    case "settings":
      return "/settings";
    case "sessions": {
      if (!route.sessionId) return "/";
      const encodedSession = encodeURIComponent(route.sessionId);
      if (route.playerViewId) {
        return `/sessions/${encodedSession}/players/${encodeURIComponent(route.playerViewId)}`;
      }
      if (!route.matchView) return `/sessions/${encodedSession}`;
      if (route.matchView.mode === "new") return `/sessions/${encodedSession}/matches/new`;
      return `/sessions/${encodedSession}/matches/${encodeURIComponent(route.matchView.matchId)}`;
    }
  }
}
