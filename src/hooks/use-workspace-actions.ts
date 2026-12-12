"use client";

import { canDeleteSession, type BadmintonSession, type SessionStatus } from "@/lib/finance";
import { getMatchFormat, matchSchema, type MatchRecord } from "@/lib/matches";
import { playerFormSchema, type Player } from "@/lib/players";
import { filterSettlementsAfterSessionDeletion, getCourtPaidByPlayer } from "@/lib/settlement";
import type { QueuedMethod } from "@/lib/sync-queue";
import { sessionSchema, splitCourtCost } from "@/lib/finance";
import type { BettingPayment } from "@/lib/settlement";
import type { GroupSummary, WorkspaceData } from "@/lib/workspace-types";

type Inputs = {
  canManage: boolean;
  activeGroup: GroupSummary | null;
  players: Player[];
  sessions: BadmintonSession[];
  matches: MatchRecord[];
  bettingPayments: BettingPayment[];
  patchWorkspaceData: (updater: (current: WorkspaceData) => WorkspaceData) => void;
  queueGroupSync: (
    groupId: string,
    request: { url: string; method: QueuedMethod; body: unknown },
    coalesceKey?: string,
  ) => void;
  dropQueuedByKey: (coalesceKey: string) => void;
  /** Called after a session and its summary are deleted, e.g. to leave that session's screen. */
  onSessionRemoved?: (sessionId: string) => void;
};

/**
 * Every change a screen can make to the workspace (players, sessions, court payments, matches,
 * settlements). Each one validates, updates the local data at once, and queues the server request.
 * Handlers return `false`/an error result instead of throwing so screens can show a message.
 */
export function useWorkspaceActions({
  canManage,
  activeGroup,
  players,
  sessions,
  matches,
  bettingPayments,
  patchWorkspaceData,
  queueGroupSync,
  dropQueuedByKey,
  onSessionRemoved,
}: Inputs) {
  function addInlinePlayer(rawName: string): { ok: true; player: Player } | { ok: false; error: string } {
    if (!canManage) {
      return { ok: false, error: "Only organizers and score recorders can add players." };
    }
    const result = playerFormSchema.safeParse({ name: rawName });
    if (!result.success) {
      return { ok: false, error: result.error.issues[0]?.message ?? "Enter a valid player name." };
    }
    const normalized = result.data.name.toLocaleLowerCase();
    const existing = players.find((player) => player.name.trim().toLocaleLowerCase() === normalized);
    if (existing) {
      if (!existing.isActive) {
        const reactivated: Player = { ...existing, isActive: true };
        if (!activeGroup) return { ok: false, error: "No workspace is selected." };
        const groupId = activeGroup.id;
        patchWorkspaceData((data) => ({
          ...data,
          players: data.players.map((p) => (p.id === existing.id ? reactivated : p)),
        }));
        queueGroupSync(groupId, { url: `/api/players/${existing.id}`, method: "PATCH", body: { groupId, isActive: true } }, `player:${existing.id}`);
        return { ok: true, player: reactivated };
      }
      return { ok: true, player: existing };
    }

    const created: Player = {
      id: crypto.randomUUID(),
      name: result.data.name,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    if (!activeGroup) return { ok: false, error: "No workspace is selected." };
    const groupId = activeGroup.id;
    patchWorkspaceData((data) => ({
      ...data,
      players: [...data.players, created],
    }));
    queueGroupSync(groupId, { url: "/api/players", method: "POST", body: { id: created.id, groupId, name: created.name } });
    return { ok: true, player: created };
  }

  function saveSession(session: BadmintonSession): boolean {
    if (!canManage) return false;
    const isExisting = sessions.some((current) => current.id === session.id);
    const hasLiveMatch = matches.some((m) => m.sessionId === session.id && m.status === "in_progress");
    const safeSession: BadmintonSession = hasLiveMatch && session.status !== "completed"
      ? { ...session, workflowStep: "result" }
      : session;

    if (!activeGroup) return false;
    const singleResult = sessionSchema.safeParse(safeSession);
    if (!singleResult.success) return false;
    const groupId = activeGroup.id;
    patchWorkspaceData((data) => ({
      ...data,
      sessions: data.sessions.some((current) => current.id === singleResult.data.id)
        ? data.sessions.map((current) => current.id === singleResult.data.id ? singleResult.data : current)
        : [...data.sessions, singleResult.data],
    }));
    queueGroupSync(
      groupId,
      isExisting
        ? { url: `/api/sessions/${singleResult.data.id}`, method: "PATCH", body: { groupId, session: singleResult.data } }
        : { url: "/api/sessions", method: "POST", body: { groupId, session: singleResult.data } },
      isExisting ? `session:${singleResult.data.id}` : undefined,
    );
    return true;
  }

  function updateSessionStatus(sessionId: string, status: SessionStatus): boolean {
    const target = sessions.find((session) => session.id === sessionId);
    if (!target) return false;
    return saveSession({ ...target, status });
  }

  function deleteSession(sessionId: string): boolean {
    if (!canManage) return false;
    const session = sessions.find((item) => item.id === sessionId);
    const matchCount = matches.filter((match) => match.sessionId === sessionId).length;
    if (!session || !canDeleteSession(session, matchCount)) return false;

    if (!activeGroup) return false;
    const groupId = activeGroup.id;
    patchWorkspaceData((data) => ({
      ...data,
      sessions: data.sessions.filter((item) => item.id !== sessionId),
    }));
    queueGroupSync(groupId, { url: `/api/sessions/${sessionId}`, method: "DELETE", body: { groupId } });
    return true;
  }

  function deleteSessionSummary(sessionId: string): boolean {
    if (!canManage) return false;
    const session = sessions.find((item) => item.id === sessionId);
    if (!session) return false;

    const deletedSessionMatches = matches.filter((match) => match.sessionId === sessionId);
    const remainingMatches = matches.filter((match) => match.sessionId !== sessionId);
    const { remainingPayments } = filterSettlementsAfterSessionDeletion(
      remainingMatches,
      bettingPayments,
      session,
      deletedSessionMatches,
    );

    if (!activeGroup) return false;
    const groupId = activeGroup.id;
    patchWorkspaceData((data) => ({
      ...data,
      sessions: data.sessions.filter((item) => item.id !== sessionId),
      matches: data.matches.filter((match) => match.sessionId !== sessionId),
      bettingPayments: remainingPayments,
    }));
    onSessionRemoved?.(sessionId);
    queueGroupSync(groupId, { url: `/api/sessions/${sessionId}`, method: "DELETE", body: { groupId, deleteSummary: true } });
    return true;
  }

  function recordCourtPayment(sessionId: string, fromPlayerId: string, amountPaise: number): boolean {
    if (!canManage) return false;
    const session = sessions.find((current) => current.id === sessionId);
    if (!session || session.status === "cancelled" || fromPlayerId === session.bookedByPlayerId) return false;
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) return false;
    const shares = splitCourtCost(session.courtCostPaise, session.playerIds);
    const alreadyPaid = getCourtPaidByPlayer(session, fromPlayerId);
    if (alreadyPaid + amountPaise > (shares[fromPlayerId] ?? 0)) return false;

    const payment = {
      id: crypto.randomUUID(),
      fromPlayerId,
      toPlayerId: session.bookedByPlayerId,
      amountPaise,
      createdAt: new Date().toISOString(),
    };

    if (!activeGroup) return false;
    const groupId = activeGroup.id;
    patchWorkspaceData((data) => ({
      ...data,
      sessions: data.sessions.map((item) => item.id === sessionId
        ? { ...item, courtPayments: [...item.courtPayments, payment] }
        : item),
    }));
    queueGroupSync(groupId, { url: `/api/sessions/${sessionId}/court-payments`, method: "POST", body: { id: payment.id, groupId, fromPlayerId, amountPaise } });
    return true;
  }

  function undoCourtPayment(sessionId: string, paymentId: string): boolean {
    if (!canManage) return false;
    const session = sessions.find((current) => current.id === sessionId);
    if (!session || !session.courtPayments.some((p) => p.id === paymentId)) return false;

    if (!activeGroup) return false;
    const groupId = activeGroup.id;
    patchWorkspaceData((data) => ({
      ...data,
      sessions: data.sessions.map((item) => item.id === sessionId
        ? { ...item, courtPayments: item.courtPayments.filter((p) => p.id !== paymentId) }
        : item),
    }));
    queueGroupSync(groupId, { url: `/api/sessions/${sessionId}/court-payments/${paymentId}`, method: "DELETE", body: { groupId } });
    return true;
  }

  function saveMatch(match: MatchRecord): boolean {
    if (!canManage) return false;

    if (!activeGroup) return false;
    const singleResult = matchSchema.safeParse(match);
    if (!singleResult.success) return false;
    const groupId = activeGroup.id;
    patchWorkspaceData((data) => ({
      ...data,
      matches: data.matches.some((current) => current.id === singleResult.data.id)
        ? data.matches.map((current) => current.id === singleResult.data.id ? singleResult.data : current)
        : [...data.matches, singleResult.data],
    }));
    queueGroupSync(groupId, { url: `/api/matches/${singleResult.data.id}`, method: "PATCH", body: { groupId, match: singleResult.data } });
    return true;
  }

  function deleteMatch(matchId: string): boolean {
    if (!canManage) return false;

    if (!activeGroup) return false;
    const groupId = activeGroup.id;
    patchWorkspaceData((data) => ({
      ...data,
      matches: data.matches.filter((match) => match.id !== matchId),
    }));
    queueGroupSync(groupId, { url: `/api/matches/${matchId}`, method: "DELETE", body: { groupId } });
    return true;
  }

  function startSessionMatch(sessionId: string, match: MatchRecord): { ok: true } | { ok: false; error: string } {
    if (!canManage) return { ok: false, error: "Only organizers and score recorders can start matches." };
    const session = sessions.find((item) => item.id === sessionId);
    if (!session || session.status === "completed" || session.status === "cancelled") {
      return { ok: false, error: "This session is closed and cannot start new matches." };
    }
    if (match.status !== "in_progress" || match.winningTeam !== null) {
      return { ok: false, error: "New matches must start in progress without a winner." };
    }
    const liveMatchesForSession = matches.filter((item) => item.sessionId === sessionId && item.status === "in_progress");
    if (liveMatchesForSession.length >= 2) {
      return { ok: false, error: "2 matches are already live. Finish one before starting another." };
    }
    if (matches.some((item) => item.sessionId === sessionId && item.matchNumber === match.matchNumber)) {
      return { ok: false, error: `Match #${match.matchNumber} already exists in this session.` };
    }
    const matchPlayers = [...match.teamAPlayerIds, ...match.teamBPlayerIds];
    if (matchPlayers.some((playerId) => !session.playerIds.includes(playerId))) {
      return { ok: false, error: "All match players must be confirmed in this session." };
    }
    const busyPlayerIds = new Set(liveMatchesForSession.flatMap((item) => [...item.teamAPlayerIds, ...item.teamBPlayerIds]));
    if (matchPlayers.some((playerId) => busyPlayerIds.has(playerId))) {
      return { ok: false, error: "One of the selected players is already playing on the other court." };
    }

    const nextFormat = getMatchFormat(match);

    if (!activeGroup) return { ok: false, error: "No workspace is selected." };
    const groupId = activeGroup.id;
    // Clear any superseded draft session patch so it cannot revert workflowStep after match start.
    dropQueuedByKey(`session:${sessionId}`);
    patchWorkspaceData((data) => ({
      ...data,
      matches: [...data.matches, match],
      sessions: data.sessions.map((item) => item.id === sessionId
        ? {
          ...item,
          status: "active",
          workflowStep: "result",
          lastMatchFormat: nextFormat,
          draftTeamAPlayerIds: [],
          draftTeamBPlayerIds: [],
          draftBettingPairs: [],
        }
        : item),
    }));
    queueGroupSync(groupId, { url: "/api/matches", method: "POST", body: { groupId, match } });
    return { ok: true };
  }

  function resolveSessionMatch(sessionId: string, match: MatchRecord): boolean {
    if (!canManage) return false;
    const existing = matches.find((item) => item.id === match.id && item.sessionId === sessionId);
    if (!existing || existing.status !== "in_progress" || (match.status !== "completed" && match.status !== "abandoned")) return false;

    const hasOtherLiveMatch = matches.some(
      (item) => item.sessionId === sessionId && item.id !== match.id && item.status === "in_progress",
    );
    const nextStep = hasOtherLiveMatch ? "result" : "next_match";

    if (!activeGroup) return false;
    const groupId = activeGroup.id;
    dropQueuedByKey(`session:${sessionId}`);
    patchWorkspaceData((data) => ({
      ...data,
      matches: data.matches.map((item) => item.id === match.id ? match : item),
      sessions: data.sessions.map((item) => item.id === sessionId
        ? { ...item, status: "active", workflowStep: nextStep }
        : item),
    }));
    queueGroupSync(groupId, { url: `/api/matches/${match.id}`, method: "PATCH", body: { groupId, match } });
    return true;
  }

  function endSession(sessionId: string): boolean {
    if (!canManage) return false;
    if (matches.some((match) => match.sessionId === sessionId && match.status === "in_progress")) return false;
    const session = sessions.find((item) => item.id === sessionId);
    if (!session) return false;
    return saveSession({ ...session, status: "completed", workflowStep: "summary" });
  }

  function recordBettingPayment(
    fromPlayerId: string,
    toPlayerId: string,
    amountPaise: number,
    settlementType: "betting" | "combined" = "betting",
    sessionId?: string,
  ): boolean {
    if (!canManage) return false;
    if (fromPlayerId === toPlayerId || !Number.isSafeInteger(amountPaise) || amountPaise <= 0) return false;
    if (!players.some((p) => p.id === fromPlayerId) || !players.some((p) => p.id === toPlayerId)) return false;

    const payment = {
      id: crypto.randomUUID(),
      fromPlayerId,
      toPlayerId,
      amountPaise,
      settlementType,
      createdAt: new Date().toISOString(),
    };

    if (!activeGroup) return false;
    const groupId = activeGroup.id;
    patchWorkspaceData((data) => ({
      ...data,
      bettingPayments: [...data.bettingPayments, payment],
    }));
    queueGroupSync(groupId, { url: "/api/settlements", method: "POST", body: { id: payment.id, groupId, sessionId, fromPlayerId, toPlayerId, amountPaise, settlementType } });
    return true;
  }

  function undoSettlement(settlementId: string): boolean {
    if (!canManage) return false;
    if (!bettingPayments.some((p) => p.id === settlementId)) return false;

    if (!activeGroup) return false;
    const groupId = activeGroup.id;
    patchWorkspaceData((data) => ({
      ...data,
      bettingPayments: data.bettingPayments.filter((p) => p.id !== settlementId),
    }));
    queueGroupSync(groupId, { url: `/api/settlements/${settlementId}`, method: "DELETE", body: { groupId } });
    return true;
  }

  return {
    saveSession,
    updateSessionStatus,
    deleteSession,
    deleteSessionSummary,
    recordCourtPayment,
    undoCourtPayment,
    saveMatch,
    deleteMatch,
    startSessionMatch,
    resolveSessionMatch,
    endSession,
    recordBettingPayment,
    undoSettlement,
    addInlinePlayer,
  };
}
