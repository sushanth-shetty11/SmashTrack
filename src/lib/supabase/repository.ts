import { NextResponse } from "next/server";
import type { BadmintonSession } from "@/lib/finance";
import type { MatchRecord } from "@/lib/matches";
import type { Player } from "@/lib/players";
import type { BettingPayment } from "@/lib/settlement";
import { getSupabaseConfig, isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  emptyWorkspaceData,
  type GroupRole,
  type GroupSummary,
  type SessionSummaryLookup,
  type WorkspaceBootstrap,
  type WorkspaceData,
} from "@/lib/workspace-types";

type GroupRow = {
  id: string;
  name: string;
  invite_code: string | null;
  role: GroupRole;
  created_at: string;
};

type PlayerRow = {
  id: string;
  name: string;
  skill_rating: number;
  is_active: boolean;
  created_at: string;
};

type SessionRow = {
  id: string;
  name: string;
  session_date: string;
  start_time: string;
  end_time: string;
  court_cost_paise: number | string;
  booked_by_player_id: string;
  default_bet_paise: number | string;
  status: BadmintonSession["status"];
  summary_code?: string | null;
  players_confirmed: boolean;
  workflow_step: BadmintonSession["workflowStep"];
  draft_team_a_player_ids: string[] | null;
  draft_team_b_player_ids: string[] | null;
  draft_betting_pairs: BadmintonSession["draftBettingPairs"] | null;
  created_at: string;
};

type SessionPlayerRow = {
  session_id: string;
  player_id: string;
  created_at: string;
};

type CourtPaymentRow = {
  id: string;
  session_id: string;
  from_player_id: string;
  to_player_id: string;
  amount_paise: number | string;
  created_at: string;
};

type MatchRow = {
  id: string;
  session_id: string;
  match_number: number;
  winning_team: "A" | "B" | null;
  status: MatchRecord["status"];
  created_at: string;
  updated_at: string;
};

type MatchPlayerRow = {
  match_id: string;
  player_id: string;
  team: "A" | "B";
  created_at: string;
};

type BettingPairRow = {
  id: string;
  match_id: string;
  pairing_number: number;
  player_a_id: string;
  player_b_id: string;
  bet_amount_paise: number | string;
};

type SettlementRow = {
  id: string;
  from_player_id: string;
  to_player_id: string;
  amount_paise: number | string;
  created_at: string;
};

export function mapGroupRow(row: GroupRow): GroupSummary {
  return {
    id: row.id,
    name: row.name,
    inviteCode: row.invite_code,
    role: row.role,
    createdAt: row.created_at,
  };
}

export function mapPlayerRow(row: PlayerRow): Player {
  return {
    id: row.id,
    name: row.name,
    skillRating: Number(row.skill_rating),
    isActive: row.is_active,
    createdAt: row.created_at,
  };
}

export async function loadGroupWorkspaceData(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  groupId: string,
): Promise<WorkspaceData> {
  const [
    playersRes,
    sessionsRes,
    sessionPlayersRes,
    courtPaymentsRes,
    matchesRes,
    matchPlayersRes,
    bettingPairsRes,
    settlementsRes,
  ] = await Promise.all([
    supabase
      .from("players")
      .select("id, name, skill_rating, is_active, created_at")
      .eq("group_id", groupId)
      .order("created_at", { ascending: true }),
    supabase
      .from("sessions")
      .select(
        "id, name, session_date, start_time, end_time, court_cost_paise, booked_by_player_id, default_bet_paise, status, summary_code, players_confirmed, workflow_step, draft_team_a_player_ids, draft_team_b_player_ids, draft_betting_pairs, created_at",
      )
      .eq("group_id", groupId)
      .order("session_date", { ascending: false }),
    supabase
      .from("session_players")
      .select("session_id, player_id, created_at")
      .eq("group_id", groupId)
      .order("created_at", { ascending: true }),
    supabase
      .from("court_payments")
      .select("id, session_id, from_player_id, to_player_id, amount_paise, created_at")
      .eq("group_id", groupId)
      .order("created_at", { ascending: true }),
    supabase
      .from("matches")
      .select("id, session_id, match_number, winning_team, status, created_at, updated_at")
      .eq("group_id", groupId)
      .order("match_number", { ascending: true }),
    supabase
      .from("match_players")
      .select("match_id, player_id, team, created_at")
      .eq("group_id", groupId)
      .order("created_at", { ascending: true }),
    supabase
      .from("betting_pairs")
      .select("id, match_id, pairing_number, player_a_id, player_b_id, bet_amount_paise")
      .eq("group_id", groupId)
      .order("pairing_number", { ascending: true }),
    supabase
      .from("settlements")
      .select("id, from_player_id, to_player_id, amount_paise, created_at")
      .eq("group_id", groupId)
      .eq("settlement_type", "betting")
      .order("created_at", { ascending: true }),
  ]);

  const errors = [
    playersRes.error,
    sessionsRes.error,
    sessionPlayersRes.error,
    courtPaymentsRes.error,
    matchesRes.error,
    matchPlayersRes.error,
    bettingPairsRes.error,
    settlementsRes.error,
  ].filter(Boolean);
  if (errors.length > 0) {
    throw new Error(errors[0]?.message ?? "Could not load group workspace.");
  }

  const players = ((playersRes.data ?? []) as PlayerRow[]).map(mapPlayerRow);

  const sessionPlayerMap = new Map<string, string[]>();
  for (const row of (sessionPlayersRes.data ?? []) as SessionPlayerRow[]) {
    const list = sessionPlayerMap.get(row.session_id) ?? [];
    list.push(row.player_id);
    sessionPlayerMap.set(row.session_id, list);
  }

  const courtPaymentMap = new Map<string, BadmintonSession["courtPayments"]>();
  for (const row of (courtPaymentsRes.data ?? []) as CourtPaymentRow[]) {
    const list = courtPaymentMap.get(row.session_id) ?? [];
    list.push({
      id: row.id,
      fromPlayerId: row.from_player_id,
      toPlayerId: row.to_player_id,
      amountPaise: Number(row.amount_paise),
      createdAt: row.created_at,
    });
    courtPaymentMap.set(row.session_id, list);
  }

  const sessions: BadmintonSession[] = ((sessionsRes.data ?? []) as SessionRow[]).map((row) => {
    const attendees = sessionPlayerMap.get(row.id) ?? [];
    const playerIds = attendees.includes(row.booked_by_player_id)
      ? attendees
      : [row.booked_by_player_id, ...attendees];
    return {
      id: row.id,
      name: row.name,
      sessionDate: row.session_date,
      startTime: row.start_time.slice(0, 5),
      endTime: row.end_time.slice(0, 5),
      courtCostPaise: Number(row.court_cost_paise),
      bookedByPlayerId: row.booked_by_player_id,
      defaultBetPaise: Number(row.default_bet_paise),
      status: row.status,
      summaryCode: row.summary_code ?? undefined,
      playerIds,
      playersConfirmed: row.players_confirmed,
      workflowStep: row.workflow_step,
      draftTeamAPlayerIds: row.draft_team_a_player_ids ?? [],
      draftTeamBPlayerIds: row.draft_team_b_player_ids ?? [],
      draftBettingPairs: Array.isArray(row.draft_betting_pairs) ? row.draft_betting_pairs : [],
      courtPayments: courtPaymentMap.get(row.id) ?? [],
      createdAt: row.created_at,
    };
  });

  const matchPlayerMap = new Map<string, { A: string[]; B: string[] }>();
  for (const row of (matchPlayersRes.data ?? []) as MatchPlayerRow[]) {
    const entry = matchPlayerMap.get(row.match_id) ?? { A: [], B: [] };
    entry[row.team].push(row.player_id);
    matchPlayerMap.set(row.match_id, entry);
  }

  const bettingPairMap = new Map<string, BettingPairRow[]>();
  for (const row of (bettingPairsRes.data ?? []) as BettingPairRow[]) {
    const list = bettingPairMap.get(row.match_id) ?? [];
    list.push(row);
    bettingPairMap.set(row.match_id, list);
  }

  const matches: MatchRecord[] = ((matchesRes.data ?? []) as MatchRow[])
    .map((row) => {
      const teams = matchPlayerMap.get(row.id);
      const pairs = bettingPairMap.get(row.id) ?? [];
      if (!teams || teams.A.length !== 2 || teams.B.length !== 2 || pairs.length !== 2) {
        return null;
      }
      return {
        id: row.id,
        sessionId: row.session_id,
        matchNumber: Number(row.match_number),
        teamAPlayerIds: [teams.A[0], teams.A[1]] as [string, string],
        teamBPlayerIds: [teams.B[0], teams.B[1]] as [string, string],
        bettingPairs: [
          {
            id: pairs[0].id,
            playerAId: pairs[0].player_a_id,
            playerBId: pairs[0].player_b_id,
            amountPaise: Number(pairs[0].bet_amount_paise),
          },
          {
            id: pairs[1].id,
            playerAId: pairs[1].player_a_id,
            playerBId: pairs[1].player_b_id,
            amountPaise: Number(pairs[1].bet_amount_paise),
          },
        ] as MatchRecord["bettingPairs"],
        winningTeam: row.winning_team,
        status: row.status,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
    })
    .filter((match): match is MatchRecord => match !== null);

  const bettingPayments: BettingPayment[] = ((settlementsRes.data ?? []) as SettlementRow[]).map((row) => ({
    id: row.id,
    fromPlayerId: row.from_player_id,
    toPlayerId: row.to_player_id,
    amountPaise: Number(row.amount_paise),
    createdAt: row.created_at,
  }));

  return { players, sessions, matches, bettingPayments, members: [] };
}

export async function getWorkspaceBootstrap(requestedGroupId?: string | null): Promise<WorkspaceBootstrap> {
  const supabaseConfig = getSupabaseConfig();
  if (!supabaseConfig || !isSupabaseConfigured()) {
    return {
      mode: "local",
      supabaseConfig: null,
      user: null,
      groups: [],
      activeGroup: null,
      data: emptyWorkspaceData,
    };
  }

  const supabase = await createSupabaseServerClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const claims = claimsData?.claims as { sub?: string; email?: string; user_metadata?: { full_name?: string; name?: string } } | undefined;

  let userId = claims?.sub ?? null;
  let userEmail = claims?.email ?? null;
  let userMetadata = claims?.user_metadata;

  if (claimsError || !userId) {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
      return {
        mode: "supabase",
        supabaseConfig,
        user: null,
        groups: [],
        activeGroup: null,
        data: emptyWorkspaceData,
      };
    }
    userId = userData.user.id;
    userEmail = userData.user.email ?? "Signed-in player";
    userMetadata = userData.user.user_metadata as { full_name?: string; name?: string } | undefined;
  }

  const user = {
    id: userId,
    email: userEmail ?? "Signed-in player",
  };

  const { data: groupRows, error: groupsError } = await supabase.rpc("get_my_groups");
  if (groupsError) {
    throw new Error(groupsError.message);
  }

  let groups = ((groupRows ?? []) as GroupRow[]).map(mapGroupRow);

  // Auto-provision a personal workspace on first sign-in so users land directly on the dashboard.
  if (groups.length === 0) {
    const rawName = (userMetadata?.full_name || userMetadata?.name || user.email.split("@")[0] || "").trim();
    const defaultWorkspaceName = rawName ? `${rawName}’s SmashTrack` : "My SmashTrack";

    const ensured = await supabase.rpc("ensure_user_workspace", {
      p_default_name: defaultWorkspaceName,
    });
    if (!ensured.error && Array.isArray(ensured.data) && ensured.data.length > 0) {
      groups = (ensured.data as GroupRow[]).map(mapGroupRow);
    } else {
      const created = await supabase.rpc("create_group_with_owner", {
        p_name: defaultWorkspaceName,
      });
      if (!created.error && Array.isArray(created.data) && created.data.length > 0) {
        groups = (created.data as GroupRow[]).map((row) =>
          mapGroupRow({ ...row, created_at: new Date().toISOString() }),
        );
      }
    }
  }

  const activeGroup = groups.find((group) => group.id === requestedGroupId) ?? groups[0] ?? null;

  if (!activeGroup) {
    return {
      mode: "supabase",
      supabaseConfig,
      user,
      groups,
      activeGroup: null,
      data: emptyWorkspaceData,
    };
  }

  const data = await loadGroupWorkspaceData(supabase, activeGroup.id);
  return {
    mode: "supabase",
    supabaseConfig,
    user,
    groups,
    activeGroup,
    data,
  };
}

export async function requireAuthenticatedContext() {
  if (!isSupabaseConfigured()) {
    return {
      errorResponse: NextResponse.json({ error: "Supabase is not configured." }, { status: 503 }),
    };
  }

  const supabase = await createSupabaseServerClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const claims = claimsData?.claims as { sub?: string } | undefined;
  if (!claimsError && claims?.sub) {
    return { supabase, userId: claims.sub };
  }

  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    return {
      errorResponse: NextResponse.json({ error: "Authentication required." }, { status: 401 }),
    };
  }

  return { supabase, userId: data.user.id };
}

export async function requireManageGroupContext(_groupId: string) {
  // Postgres RLS policies and RPCs enforce can_manage_group(group_id) for the authenticated user,
  // avoiding an extra group_members roundtrip on every mutation.
  void _groupId;
  return requireAuthenticatedContext();
}

export async function loadSessionSummaryByCode(code: string): Promise<SessionSummaryLookup | null> {
  if (!isSupabaseConfigured()) return null;
  const normalized = code.trim().toUpperCase();
  if (!normalized) return null;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("get_session_summary_by_code", {
    p_code: normalized,
  });
  if (error) {
    throw new Error(error.message);
  }
  if (!data || typeof data !== "object") {
    return null;
  }
  return data as SessionSummaryLookup;
}

export function apiError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}
