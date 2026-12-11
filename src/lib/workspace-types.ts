import type { BadmintonSession } from "@/lib/finance";
import type { MatchRecord } from "@/lib/matches";
import type { Player } from "@/lib/players";
import type { BettingPayment } from "@/lib/settlement";

export type GroupRole = "organizer" | "recorder" | "viewer";

export type GroupSummary = {
  id: string;
  name: string;
  inviteCode: string | null;
  role: GroupRole;
  createdAt: string;
};

export type GroupMember = {
  userId: string;
  email: string;
  role: GroupRole;
  createdAt: string;
};

export type AuthUser = {
  id: string;
  email: string;
};

export type WorkspaceData = {
  players: Player[];
  sessions: BadmintonSession[];
  matches: MatchRecord[];
  bettingPayments: BettingPayment[];
  members: GroupMember[];
};

export type SessionSummaryLookup = {
  session: BadmintonSession;
  players: Player[];
  matches: MatchRecord[];
};

export type WorkspaceBootstrap = {
  mode: "local" | "supabase";
  supabaseConfig: { url: string; anonKey: string } | null;
  user: AuthUser | null;
  groups: GroupSummary[];
  activeGroup: GroupSummary | null;
  data: WorkspaceData;
};

export const emptyWorkspaceData: WorkspaceData = {
  players: [],
  sessions: [],
  matches: [],
  bettingPayments: [],
  members: [],
};
