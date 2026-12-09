"use client";

import {
  BadgeIndianRupee,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  LayoutDashboard,
  Settings2,
  UsersRound,
  WifiOff,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import AuthScreen from "@/components/auth-screen";
import DashboardPage from "@/components/dashboard-page";
import GroupOnboarding from "@/components/group-onboarding";
import MatchesPage from "@/components/matches-page";
import { DeletePlayerDialog, PlayerFormDialog } from "@/components/player-dialog";
import PlayersPage from "@/components/players-page";
import SessionEditorModal, {
  createSessionDraft,
  sessionToDraft,
  type SessionDraft,
} from "@/components/session-editor-modal";
import SessionsPage from "@/components/sessions-page";
import SettingsPage from "@/components/settings-page";
import SettlementPage from "@/components/settlement-page";
import ToastViewport from "@/components/toast-viewport";
import { Brand, type Section } from "@/components/ui-primitives";
import { useOnlineStatus } from "@/hooks/use-pwa-install";
import { useToast } from "@/hooks/use-toast";
import {
  canDeleteSession,
  parseRupeesToPaise,
  sessionSchema,
  sessionsSchema,
  splitCourtCost,
  type BadmintonSession,
  type SessionStatus,
} from "@/lib/finance";
import { matchSchema, matchesSchema, type MatchRecord } from "@/lib/matches";
import { getPlayerInitials, playerFormSchema, type Player } from "@/lib/players";
import {
  bettingPaymentsSchema,
  getCourtPaidByPlayer,
  getNetBettingSuggestions,
} from "@/lib/settlement";
import {
  bettingPaymentsStore,
  matchesStore,
  playersStore,
  sessionsStore,
} from "@/lib/stores";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { GroupRole, GroupSummary, WorkspaceBootstrap, WorkspaceData } from "@/lib/workspace-types";

const primaryNavigation: { id: Exclude<Section, "settings">; label: string; icon: LucideIcon }[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "players", label: "Players", icon: UsersRound },
  { id: "sessions", label: "Sessions", icon: CalendarDays },
  { id: "matches", label: "Matches", icon: ClipboardList },
  { id: "settlement", label: "Settlement", icon: BadgeIndianRupee },
];

async function apiJson<T>(url: string, init: RequestInit): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const response = await fetch(url, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
      },
    });
    const payload = (await response.json().catch(() => ({}))) as T & { error?: string };
    if (!response.ok) {
      return { ok: false, error: payload.error ?? "Request failed." };
    }
    return { ok: true, data: payload };
  } catch {
    return { ok: false, error: "Network error. Check your connection and try again." };
  }
}

export default function SmashTrack({ initialBootstrap }: { initialBootstrap: WorkspaceBootstrap }) {
  const [bootstrap, setBootstrap] = useState<WorkspaceBootstrap>(initialBootstrap);
  const [showGroupSetup, setShowGroupSetup] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const syncQueueRef = useRef<Promise<void>>(Promise.resolve());
  const isOnline = useOnlineStatus();
  const { toasts, showToast, dismissToast } = useToast();

  const localPlayers = useSyncExternalStore(playersStore.subscribe, playersStore.getSnapshot, playersStore.getServerSnapshot);
  const localSessions = useSyncExternalStore(sessionsStore.subscribe, sessionsStore.getSnapshot, sessionsStore.getServerSnapshot);
  const localMatches = useSyncExternalStore(matchesStore.subscribe, matchesStore.getSnapshot, matchesStore.getServerSnapshot);
  const localBettingPayments = useSyncExternalStore(
    bettingPaymentsStore.subscribe,
    bettingPaymentsStore.getSnapshot,
    bettingPaymentsStore.getServerSnapshot,
  );

  const isSupabaseMode = bootstrap.mode === "supabase";
  const activeGroup = bootstrap.activeGroup;
  const canManage = !isSupabaseMode || activeGroup?.role === "organizer" || activeGroup?.role === "recorder";

  const players = isSupabaseMode ? bootstrap.data.players : localPlayers;
  const sessions = isSupabaseMode ? bootstrap.data.sessions : localSessions;
  const matches = isSupabaseMode ? bootstrap.data.matches : localMatches;
  const bettingPayments = isSupabaseMode ? bootstrap.data.bettingPayments : localBettingPayments;

  const [section, setSection] = useState<Section>("dashboard");
  const [isPlayerDialogOpen, setIsPlayerDialogOpen] = useState(false);
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null);
  const [playerPendingDeletion, setPlayerPendingDeletion] = useState<Player | null>(null);
  const [playerDeleteBlocker, setPlayerDeleteBlocker] = useState("");
  const [playerDeleteError, setPlayerDeleteError] = useState("");
  const [playerName, setPlayerName] = useState("");
  const [skillRating, setSkillRating] = useState(1);
  const [playerIsActive, setPlayerIsActive] = useState(true);
  const [formError, setFormError] = useState("");
  const [storageError, setStorageError] = useState("");
  const [search, setSearch] = useState("");

  const [sessionEditorOpen, setSessionEditorOpen] = useState(false);
  const [sessionEditorStep, setSessionEditorStep] = useState<"booker" | "details">("booker");
  const [sessionEditingRecord, setSessionEditingRecord] = useState<BadmintonSession | null>(null);
  const [sessionEditorDraft, setSessionEditorDraft] = useState<SessionDraft | null>(null);
  const [sessionEditorError, setSessionEditorError] = useState("");
  const [sessionBookerName, setSessionBookerName] = useState("");
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);

  useEffect(() => {
    if (pendingSyncCount === 0) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [pendingSyncCount]);

  const activePlayers = useMemo(() => players.filter((player) => player.isActive), [players]);
  const filteredPlayers = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return players
      .filter((player) => !query || player.name.toLocaleLowerCase().includes(query))
      .sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name));
  }, [players, search]);

  const sectionLabel = section === "settings"
    ? "Settings"
    : primaryNavigation.find((item) => item.id === section)?.label ?? "Dashboard";

  function patchWorkspaceData(updater: (current: WorkspaceData) => WorkspaceData) {
    setBootstrap((current) => ({
      ...current,
      data: updater(current.data),
    }));
  }

  async function refreshWorkspace(targetGroupId?: string | null) {
    const query = targetGroupId ? `?groupId=${encodeURIComponent(targetGroupId)}` : "";
    const response = await fetch(`/api/workspace${query}`, { cache: "no-store" });
    if (!response.ok) return false;
    const next = (await response.json()) as WorkspaceBootstrap;
    setBootstrap(next);
    return true;
  }

  /** Serialize background Supabase mutations in strict FIFO order so dependent inserts/updates never race. */
  function queueGroupSync(groupId: string, task: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    setPendingSyncCount((count) => count + 1);
    syncQueueRef.current = syncQueueRef.current
      .then(async () => {
        const result = await task();
        if (!result.ok) {
          setStorageError(result.error);
          showToast(result.error, "error");
          await refreshWorkspace(groupId);
        } else {
          setStorageError("");
        }
      })
      .catch(async () => {
        setStorageError("Could not sync changes. Restoring latest group data.");
        showToast("Sync error. Restoring group data.", "error");
        await refreshWorkspace(groupId);
      })
      .finally(() => {
        setPendingSyncCount((count) => Math.max(0, count - 1));
      });
  }

  async function handleSignOut() {
    if (!isSupabaseMode) return;
    await syncQueueRef.current;
    const supabase = createSupabaseBrowserClient(bootstrap.supabaseConfig);
    await supabase.auth.signOut();
    setSelectedSessionId(null);
    setShowGroupSetup(false);
    setSection("dashboard");
    await refreshWorkspace(null);
  }

  async function handleGroupReady(group: GroupSummary) {
    setShowGroupSetup(false);
    setSelectedSessionId(null);
    setSection("dashboard");
    await refreshWorkspace(group.id);
    showToast(`Switched to ${group.name}.`);
  }

  async function handleSelectGroup(groupId: string) {
    await syncQueueRef.current;
    setSelectedSessionId(null);
    await refreshWorkspace(groupId);
  }

  if (isSupabaseMode && !bootstrap.user) {
    return (
      <>
        <AuthScreen
          onAuthenticated={async () => { await refreshWorkspace(null); }}
          supabaseConfig={bootstrap.supabaseConfig}
        />
        <ToastViewport onDismiss={dismissToast} toasts={toasts} />
      </>
    );
  }

  if (isSupabaseMode && bootstrap.user && (!activeGroup || showGroupSetup)) {
    return (
      <>
        <GroupOnboarding
          onCancel={activeGroup ? () => setShowGroupSetup(false) : undefined}
          onGroupReady={handleGroupReady}
          onSignOut={handleSignOut}
          user={bootstrap.user}
        />
        <ToastViewport onDismiss={dismissToast} toasts={toasts} />
      </>
    );
  }

  function openAddPlayer() {
    if (!canManage) return;
    setEditingPlayerId(null);
    setPlayerName("");
    setSkillRating(1);
    setPlayerIsActive(true);
    setFormError("");
    setIsPlayerDialogOpen(true);
  }

  function openEditPlayer(player: Player) {
    if (!canManage) return;
    setEditingPlayerId(player.id);
    setPlayerName(player.name);
    setSkillRating(player.skillRating);
    setPlayerIsActive(player.isActive);
    setFormError("");
    setIsPlayerDialogOpen(true);
  }

  function savePlayer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = playerFormSchema.safeParse({ name: playerName, skillRating });
    if (!result.success) {
      setFormError(result.error.issues[0]?.message ?? "Check the player details.");
      return;
    }

    if (isSupabaseMode && activeGroup) {
      const groupId = activeGroup.id;
      const targetPlayerId = editingPlayerId;
      if (targetPlayerId) {
        patchWorkspaceData((data) => ({
          ...data,
          players: data.players.map((player) => player.id === targetPlayerId
            ? { ...player, name: result.data.name, skillRating: result.data.skillRating, isActive: playerIsActive }
            : player),
        }));
        queueGroupSync(groupId, () => apiJson(`/api/players/${targetPlayerId}`, {
          method: "PATCH",
          body: JSON.stringify({
            groupId,
            name: result.data.name,
            skillRating: result.data.skillRating,
            isActive: playerIsActive,
          }),
        }));
        showToast(`Updated ${result.data.name}.`);
      } else {
        const newPlayer: Player = {
          id: crypto.randomUUID(),
          name: result.data.name,
          skillRating: result.data.skillRating,
          isActive: true,
          createdAt: new Date().toISOString(),
        };
        patchWorkspaceData((data) => ({
          ...data,
          players: [...data.players, newPlayer],
        }));
        queueGroupSync(groupId, () => apiJson("/api/players", {
          method: "POST",
          body: JSON.stringify({
            id: newPlayer.id,
            groupId,
            name: newPlayer.name,
            skillRating: newPlayer.skillRating,
          }),
        }));
        showToast(`Added ${newPlayer.name}.`);
      }
      setIsPlayerDialogOpen(false);
      return;
    }

    try {
      if (editingPlayerId) {
        playersStore.update((current) => current.map((player) => player.id === editingPlayerId
          ? { ...player, name: result.data.name, skillRating: result.data.skillRating, isActive: playerIsActive }
          : player));
        showToast(`Updated ${result.data.name}.`);
      } else {
        playersStore.update((current) => [...current, {
          id: crypto.randomUUID(),
          name: result.data.name,
          skillRating: result.data.skillRating,
          isActive: true,
          createdAt: new Date().toISOString(),
        }]);
        showToast(`Added ${result.data.name}.`);
      }
      setStorageError("");
    } catch {
      setFormError("This browser could not save the roster. Check available storage and try again.");
      return;
    }
    setIsPlayerDialogOpen(false);
  }

  function requestDeletePlayer(player: Player) {
    if (!canManage) return;
    const activeMatch = matches.some((match) =>
      match.status === "in_progress"
      && [...match.teamAPlayerIds, ...match.teamBPlayerIds].includes(player.id));
    const activeSession = sessions.find((session) =>
      session.status === "active" && session.playerIds.includes(player.id));
    const bookerSession = sessions.find((session) =>
      session.status === "scheduled" && session.bookedByPlayerId === player.id);
    const paidSession = sessions.find((session) =>
      session.status === "scheduled"
      && session.playerIds.includes(player.id)
      && session.courtPayments.length > 0);

    setPlayerPendingDeletion(player);
    setPlayerDeleteError("");
    setPlayerDeleteBlocker(activeMatch
      ? "This player is in a live match. Finish the match before deleting them."
      : activeSession
        ? `End “${activeSession.name}” before deleting a player who is attending.`
        : bookerSession
          ? `Change the court booker for “${bookerSession.name}” before deleting this player.`
          : paidSession
            ? `“${paidSession.name}” has recorded court payments. Complete the session before deleting this player.`
            : "");
  }

  function clearDeletePlayerDialog() {
    setPlayerPendingDeletion(null);
    setPlayerDeleteBlocker("");
    setPlayerDeleteError("");
  }

  function confirmDeletePlayer() {
    if (!playerPendingDeletion || playerDeleteBlocker) return;
    const targetPlayer = playerPendingDeletion;

    if (isSupabaseMode && activeGroup) {
      const groupId = activeGroup.id;
      const hasHistory = sessions.some((session) =>
        session.status !== "scheduled" && session.playerIds.includes(targetPlayer.id))
        || matches.some((match) => [...match.teamAPlayerIds, ...match.teamBPlayerIds].includes(targetPlayer.id));

      patchWorkspaceData((data) => ({
        ...data,
        sessions: data.sessions.map((session) => {
          if (session.status !== "scheduled" || session.bookedByPlayerId === targetPlayer.id
            || !session.playerIds.includes(targetPlayer.id)) return session;
          return {
            ...session,
            playerIds: session.playerIds.filter((playerId) => playerId !== targetPlayer.id),
            playersConfirmed: false,
            workflowStep: "players" as const,
            draftTeamAPlayerIds: [],
            draftTeamBPlayerIds: [],
            draftBettingPairs: [],
          };
        }),
        players: hasHistory
          ? data.players.map((player) => player.id === targetPlayer.id ? { ...player, isActive: false } : player)
          : data.players.filter((player) => player.id !== targetPlayer.id),
      }));

      queueGroupSync(groupId, () => apiJson(`/api/players/${targetPlayer.id}`, {
        method: "DELETE",
        body: JSON.stringify({ groupId }),
      }));
      clearDeletePlayerDialog();
      showToast(hasHistory ? `Archived ${targetPlayer.name}.` : `Removed ${targetPlayer.name}.`, "info");
      return;
    }

    const nextSessions = sessionsSchema.safeParse(sessions.map((session) => {
      if (session.status !== "scheduled" || session.bookedByPlayerId === targetPlayer.id
        || !session.playerIds.includes(targetPlayer.id)) return session;
      return {
        ...session,
        playerIds: session.playerIds.filter((playerId) => playerId !== targetPlayer.id),
        playersConfirmed: false,
        workflowStep: "players" as const,
        draftTeamAPlayerIds: [],
        draftTeamBPlayerIds: [],
        draftBettingPairs: [],
      };
    }));
    if (!nextSessions.success) {
      setPlayerDeleteError("Could not update upcoming sessions. Try again.");
      return;
    }

    try {
      sessionsStore.update(() => nextSessions.data);
      playersStore.update((current) => current.filter((player) => player.id !== targetPlayer.id));
      setStorageError("");
      clearDeletePlayerDialog();
      showToast(`Removed ${targetPlayer.name}.`, "info");
    } catch {
      try {
        sessionsStore.update(() => sessions);
        playersStore.update(() => players);
      } catch {
        setPlayerDeleteError("Could not delete this player or restore the saved data. Check browser storage and refresh.");
        setStorageError("Check browser storage and refresh.");
        return;
      }
      setPlayerDeleteError("Could not delete this player. Check available browser storage and try again.");
      setStorageError("Check available browser storage and try again.");
    }
  }

  function navigate(nextSection: Section) {
    setSection(nextSection);
    setSearch("");
    setSelectedSessionId(null);
  }

  function openSession(sessionId: string) {
    setSelectedSessionId(sessionId);
    setSection("sessions");
  }

  function openSessionCreate() {
    if (!canManage) return;
    setSessionEditingRecord(null);
    setSessionEditorDraft(null);
    setSessionEditorError("");
    setSessionBookerName("");
    setSessionEditorStep("booker");
    setSessionEditorOpen(true);
  }

  function openSessionEdit(session: BadmintonSession) {
    if (!canManage) return;
    setSessionEditingRecord(session);
    setSessionEditorDraft(sessionToDraft(session));
    setSessionEditorError("");
    setSessionEditorStep("details");
    setSessionEditorOpen(true);
  }

  function closeSessionEditor() {
    setSessionEditorOpen(false);
    setSessionEditingRecord(null);
    setSessionEditorDraft(null);
    setSessionEditorError("");
  }

  function updateSessionDraft<Key extends keyof SessionDraft>(key: Key, value: SessionDraft[Key]) {
    setSessionEditorDraft((current) => current ? { ...current, [key]: value } : current);
  }

  function selectSessionBookerId(bookedByPlayerId: string) {
    setSessionEditorDraft((current) => current ? {
      ...current,
      bookedByPlayerId,
      playerIds: sessionEditingRecord
        ? (current.playerIds.includes(bookedByPlayerId) ? current.playerIds : [...current.playerIds, bookedByPlayerId])
        : [bookedByPlayerId],
    } : current);
  }

  function pickExistingBooker(player: Player) {
    setSessionEditorDraft(createSessionDraft(player.id));
    setSessionEditorStep("details");
    setSessionEditorError("");
  }

  function continueWithSessionBooker(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = playerFormSchema.safeParse({ name: sessionBookerName, skillRating: 1 });
    if (!result.success) {
      setSessionEditorError(result.error.issues[0]?.message ?? "Enter the court booker’s name.");
      return;
    }

    const normalizedName = result.data.name.toLocaleLowerCase();
    const existingPlayer = players.find((player) =>
      player.name.trim().toLocaleLowerCase() === normalizedName);

    const booker: Player = existingPlayer
      ? { ...existingPlayer, isActive: true }
      : {
        id: crypto.randomUUID(),
        name: result.data.name,
        skillRating: 1,
        isActive: true,
        createdAt: new Date().toISOString(),
      };

    if (isSupabaseMode && activeGroup) {
      const groupId = activeGroup.id;
      if (existingPlayer && !existingPlayer.isActive) {
        patchWorkspaceData((data) => ({
          ...data,
          players: data.players.map((player) => player.id === existingPlayer.id ? booker : player),
        }));
        queueGroupSync(groupId, () => apiJson(`/api/players/${existingPlayer.id}`, {
          method: "PATCH",
          body: JSON.stringify({ groupId, isActive: true }),
        }));
      } else if (!existingPlayer) {
        patchWorkspaceData((data) => ({
          ...data,
          players: [...data.players, booker],
        }));
        queueGroupSync(groupId, () => apiJson("/api/players", {
          method: "POST",
          body: JSON.stringify({
            id: booker.id,
            groupId,
            name: booker.name,
            skillRating: booker.skillRating,
          }),
        }));
      }
    } else {
      try {
        if (existingPlayer && !existingPlayer.isActive) {
          playersStore.update((current) => current.map((player) =>
            player.id === existingPlayer.id ? booker : player));
        } else if (!existingPlayer) {
          playersStore.update((current) => [...current, booker]);
        }
        setStorageError("");
      } catch {
        setSessionEditorError("Could not save the court booker. Check browser storage and try again.");
        setStorageError("Check browser storage and try again.");
        return;
      }
    }

    setSessionEditorDraft(createSessionDraft(booker.id));
    setSessionEditorStep("details");
    setSessionEditorError("");
  }

  function saveSessionEditor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!sessionEditorDraft) return;
    const draft = sessionEditorDraft;
    const editingSession = sessionEditingRecord;
    const courtCostPaise = parseRupeesToPaise(draft.courtCost);
    const defaultBetPaise = parseRupeesToPaise(draft.defaultBet);
    if (courtCostPaise === null || defaultBetPaise === null) {
      setSessionEditorError("Enter valid amounts with up to two decimal places.");
      return;
    }
    if (draft.endTime <= draft.startTime) {
      setSessionEditorError("End time must be later than start time.");
      return;
    }
    if (draft.playerIds.length === 0 || !draft.playerIds.includes(draft.bookedByPlayerId)) {
      setSessionEditorError("Select at least one attending player, including the court booker.");
      return;
    }
    if (editingSession?.courtPayments.length) {
      const attendeesChanged = [...draft.playerIds].sort().join() !== [...editingSession.playerIds].sort().join();
      if (attendeesChanged || courtCostPaise !== editingSession.courtCostPaise || draft.bookedByPlayerId !== editingSession.bookedByPlayerId) {
        setSessionEditorError("Attendance, court cost, and booker cannot change after payments are recorded.");
        return;
      }
    }

    const nextSession: BadmintonSession = {
      id: editingSession?.id ?? crypto.randomUUID(),
      name: draft.name.trim() || "Badminton session",
      sessionDate: draft.sessionDate,
      startTime: draft.startTime,
      endTime: draft.endTime,
      courtCostPaise,
      bookedByPlayerId: draft.bookedByPlayerId,
      defaultBetPaise,
      status: editingSession?.status ?? "scheduled",
      playerIds: draft.playerIds,
      playersConfirmed: editingSession?.playersConfirmed ?? false,
      workflowStep: editingSession?.workflowStep ?? "players",
      draftTeamAPlayerIds: editingSession?.draftTeamAPlayerIds ?? [],
      draftTeamBPlayerIds: editingSession?.draftTeamBPlayerIds ?? [],
      draftBettingPairs: editingSession?.draftBettingPairs ?? [],
      courtPayments: editingSession?.courtPayments ?? [],
      createdAt: editingSession?.createdAt ?? new Date().toISOString(),
    };
    const parsedSession = sessionSchema.safeParse(nextSession);
    if (!parsedSession.success) {
      setSessionEditorError(
        parsedSession.error.issues[0]?.message ?? "The session could not be saved. Check the details and try again.",
      );
      return;
    }
    if (!saveSession(parsedSession.data)) {
      setSessionEditorError("Only organizers and score recorders can save sessions.");
      return;
    }

    closeSessionEditor();
    setSelectedSessionId(parsedSession.data.id);
    setSection("sessions");
    showToast(editingSession ? `Updated “${parsedSession.data.name}”.` : `Created “${parsedSession.data.name}”.`);
  }

  function saveSession(session: BadmintonSession): boolean {
    if (!canManage) return false;
    const isExisting = sessions.some((current) => current.id === session.id);

    if (isSupabaseMode && activeGroup) {
      const singleResult = sessionSchema.safeParse(session);
      if (!singleResult.success) return false;
      const groupId = activeGroup.id;
      patchWorkspaceData((data) => ({
        ...data,
        sessions: data.sessions.some((current) => current.id === singleResult.data.id)
          ? data.sessions.map((current) => current.id === singleResult.data.id ? singleResult.data : current)
          : [...data.sessions, singleResult.data],
      }));
      queueGroupSync(groupId, () => isExisting
        ? apiJson(`/api/sessions/${singleResult.data.id}`, {
          method: "PATCH",
          body: JSON.stringify({ groupId, session: singleResult.data }),
        })
        : apiJson("/api/sessions", {
          method: "POST",
          body: JSON.stringify({ groupId, session: singleResult.data }),
        }));
      return true;
    }

    const result = sessionsSchema.safeParse(
      isExisting
        ? sessions.map((current) => current.id === session.id ? session : current)
        : [...sessions, session],
    );
    if (!result.success) return false;

    try {
      sessionsStore.update(() => result.data);
      return true;
    } catch {
      return false;
    }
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

    if (isSupabaseMode && activeGroup) {
      const groupId = activeGroup.id;
      patchWorkspaceData((data) => ({
        ...data,
        sessions: data.sessions.filter((item) => item.id !== sessionId),
      }));
      queueGroupSync(groupId, () => apiJson(`/api/sessions/${sessionId}`, {
        method: "DELETE",
        body: JSON.stringify({ groupId }),
      }));
      return true;
    }

    try {
      sessionsStore.update((current) => current.filter((item) => item.id !== sessionId));
      return true;
    } catch {
      return false;
    }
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

    if (isSupabaseMode && activeGroup) {
      const groupId = activeGroup.id;
      patchWorkspaceData((data) => ({
        ...data,
        sessions: data.sessions.map((item) => item.id === sessionId
          ? { ...item, courtPayments: [...item.courtPayments, payment] }
          : item),
      }));
      queueGroupSync(groupId, () => apiJson(`/api/sessions/${sessionId}/court-payments`, {
        method: "POST",
        body: JSON.stringify({ id: payment.id, groupId, fromPlayerId, amountPaise }),
      }));
      return true;
    }

    try {
      sessionsStore.update((current) => current.map((item) => item.id === sessionId
        ? { ...item, courtPayments: [...item.courtPayments, payment] }
        : item));
      return true;
    } catch {
      return false;
    }
  }

  function saveMatch(match: MatchRecord): boolean {
    if (!canManage) return false;

    if (isSupabaseMode && activeGroup) {
      const singleResult = matchSchema.safeParse(match);
      if (!singleResult.success) return false;
      const groupId = activeGroup.id;
      patchWorkspaceData((data) => ({
        ...data,
        matches: data.matches.some((current) => current.id === singleResult.data.id)
          ? data.matches.map((current) => current.id === singleResult.data.id ? singleResult.data : current)
          : [...data.matches, singleResult.data],
      }));
      queueGroupSync(groupId, () => apiJson(`/api/matches/${singleResult.data.id}`, {
        method: "PATCH",
        body: JSON.stringify({ groupId, match: singleResult.data }),
      }));
      return true;
    }

    const next = matches.some((current) => current.id === match.id)
      ? matches.map((current) => current.id === match.id ? match : current)
      : [...matches, match];
    const result = matchesSchema.safeParse(next);
    if (!result.success) return false;

    try {
      matchesStore.update(() => result.data);
      return true;
    } catch {
      return false;
    }
  }

  function deleteMatch(matchId: string): boolean {
    if (!canManage) return false;

    if (isSupabaseMode && activeGroup) {
      const groupId = activeGroup.id;
      patchWorkspaceData((data) => ({
        ...data,
        matches: data.matches.filter((match) => match.id !== matchId),
      }));
      queueGroupSync(groupId, () => apiJson(`/api/matches/${matchId}`, {
        method: "DELETE",
        body: JSON.stringify({ groupId }),
      }));
      return true;
    }

    try {
      matchesStore.update((current) => current.filter((match) => match.id !== matchId));
      return true;
    } catch {
      return false;
    }
  }

  function persistLocalSessionMatch(
    sessionId: string,
    match: MatchRecord,
    resultStatus: SessionStatus,
    workflowStep: BadmintonSession["workflowStep"],
  ) {
    const currentSession = sessions.find((session) => session.id === sessionId);
    if (!currentSession || match.sessionId !== sessionId || !currentSession.playersConfirmed) return false;
    const nextMatches = matches.some((item) => item.id === match.id)
      ? matches.map((item) => item.id === match.id ? match : item)
      : [...matches, match];
    const matchResult = matchesSchema.safeParse(nextMatches);
    const nextSessions = sessions.map((session) => session.id === sessionId
      ? { ...session, status: resultStatus, workflowStep }
      : session);
    const sessionResult = sessionsSchema.safeParse(nextSessions);
    if (!matchResult.success || !sessionResult.success) return false;

    try {
      matchesStore.update(() => matchResult.data);
      sessionsStore.update(() => sessionResult.data);
      return true;
    } catch {
      try {
        matchesStore.update(() => matches);
        sessionsStore.update(() => sessions);
      } catch {
        return false;
      }
      return false;
    }
  }

  function startSessionMatch(sessionId: string, match: MatchRecord): boolean {
    if (!canManage) return false;
    const session = sessions.find((item) => item.id === sessionId);
    if (!session || session.status === "completed" || session.status === "cancelled") return false;
    if (match.status !== "in_progress" || match.winningTeam !== null) return false;
    if (matches.some((item) => item.sessionId === sessionId && item.status === "in_progress")) return false;
    if (matches.some((item) => item.sessionId === sessionId && item.matchNumber === match.matchNumber)) return false;
    const matchPlayers = [...match.teamAPlayerIds, ...match.teamBPlayerIds];
    if (matchPlayers.some((playerId) => !session.playerIds.includes(playerId))) return false;

    if (isSupabaseMode && activeGroup) {
      const groupId = activeGroup.id;
      patchWorkspaceData((data) => ({
        ...data,
        matches: [...data.matches, match],
        sessions: data.sessions.map((item) => item.id === sessionId
          ? { ...item, status: "active", workflowStep: "result" }
          : item),
      }));
      queueGroupSync(groupId, () => apiJson("/api/matches", {
        method: "POST",
        body: JSON.stringify({ groupId, match }),
      }));
      return true;
    }

    return persistLocalSessionMatch(sessionId, match, "active", "result");
  }

  function resolveSessionMatch(sessionId: string, match: MatchRecord): boolean {
    if (!canManage) return false;
    const existing = matches.find((item) => item.id === match.id && item.sessionId === sessionId);
    if (!existing || existing.status !== "in_progress" || (match.status !== "completed" && match.status !== "abandoned")) return false;

    if (isSupabaseMode && activeGroup) {
      const groupId = activeGroup.id;
      patchWorkspaceData((data) => ({
        ...data,
        matches: data.matches.map((item) => item.id === match.id ? match : item),
        sessions: data.sessions.map((item) => item.id === sessionId
          ? { ...item, status: "active", workflowStep: "next_match" }
          : item),
      }));
      queueGroupSync(groupId, () => apiJson(`/api/matches/${match.id}`, {
        method: "PATCH",
        body: JSON.stringify({ groupId, match }),
      }));
      return true;
    }

    return persistLocalSessionMatch(sessionId, match, "active", "next_match");
  }

  function endSession(sessionId: string): boolean {
    if (!canManage) return false;
    if (matches.some((match) => match.sessionId === sessionId && match.status === "in_progress")) return false;
    const session = sessions.find((item) => item.id === sessionId);
    if (!session) return false;
    return saveSession({ ...session, status: "completed", workflowStep: "summary" });
  }

  function recordBettingPayment(fromPlayerId: string, toPlayerId: string, amountPaise: number): boolean {
    if (!canManage) return false;
    const suggested = getNetBettingSuggestions(matches, bettingPayments)
      .find((payment) => payment.fromPlayerId === fromPlayerId && payment.toPlayerId === toPlayerId);
    if (!suggested || !Number.isSafeInteger(amountPaise) || amountPaise <= 0 || amountPaise > suggested.amountPaise) return false;

    const payment = {
      id: crypto.randomUUID(),
      fromPlayerId,
      toPlayerId,
      amountPaise,
      createdAt: new Date().toISOString(),
    };

    if (isSupabaseMode && activeGroup) {
      const groupId = activeGroup.id;
      patchWorkspaceData((data) => ({
        ...data,
        bettingPayments: [...data.bettingPayments, payment],
      }));
      queueGroupSync(groupId, () => apiJson("/api/settlements", {
        method: "POST",
        body: JSON.stringify({ id: payment.id, groupId, fromPlayerId, toPlayerId, amountPaise }),
      }));
      return true;
    }

    const result = bettingPaymentsSchema.safeParse([...bettingPayments, payment]);
    if (!result.success) return false;
    try {
      bettingPaymentsStore.update(() => result.data);
      return true;
    } catch {
      return false;
    }
  }

  async function updateMemberRole(userId: string, role: GroupRole): Promise<boolean> {
    if (!activeGroup) return false;
    const res = await apiJson<{ ok: boolean }>(`/api/groups/${activeGroup.id}/members`, {
      method: "PATCH",
      body: JSON.stringify({ action: "update_role", userId, role }),
    });
    if (!res.ok) return false;
    await refreshWorkspace(activeGroup.id);
    return true;
  }

  async function removeMember(userId: string): Promise<boolean> {
    if (!activeGroup) return false;
    const res = await apiJson<{ ok: boolean }>(`/api/groups/${activeGroup.id}/members`, {
      method: "DELETE",
      body: JSON.stringify({ userId }),
    });
    if (!res.ok) return false;
    await refreshWorkspace(activeGroup.id);
    return true;
  }

  async function regenerateInviteCode(): Promise<boolean> {
    if (!activeGroup) return false;
    const res = await apiJson<{ inviteCode: string }>(`/api/groups/${activeGroup.id}/members`, {
      method: "PATCH",
      body: JSON.stringify({ action: "regenerate_invite" }),
    });
    if (!res.ok) return false;
    await refreshWorkspace(activeGroup.id);
    return true;
  }

  const workspaceLabel = isSupabaseMode && activeGroup
    ? `${activeGroup.name} · ${activeGroup.role}`
    : "Organizer workspace";

  const avatarInitials = bootstrap.user?.email
    ? getPlayerInitials(bootstrap.user.email.split("@")[0].replace(/[._-]+/g, " ")) || "ST"
    : "ST";

  return (
    <div className="app-frame">
      <aside className="sidebar" aria-label="Main navigation">
        <Brand onClick={() => navigate("dashboard")} />
        <nav className="nav-group">
          <p className="nav-caption">Scorebook</p>
          {primaryNavigation.map(({ id, label, icon: Icon }) => (
            <button
              aria-current={section === id ? "page" : undefined}
              className={`nav-item${section === id ? " active" : ""}`}
              key={id}
              onClick={() => navigate(id)}
              type="button"
            >
              <Icon size={17} strokeWidth={1.9} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button
            aria-current={section === "settings" ? "page" : undefined}
            className={`nav-item${section === "settings" ? " active" : ""}`}
            onClick={() => navigate("settings")}
            type="button"
          >
            <Settings2 size={17} strokeWidth={1.9} />
            <span>Settings</span>
          </button>
          <div className={`local-chip${isSupabaseMode ? " is-connected" : ""}`}>
            <span />
            {pendingSyncCount > 0 ? "Saving…" : isSupabaseMode ? activeGroup?.name ?? "Supabase synced" : "Local development mode"}
          </div>
        </div>
      </aside>

      <div className="workspace">
        <header className="mobile-header">
          <Brand onClick={() => navigate("dashboard")} />
          <div className="mobile-header-actions">
            <span className={`mobile-local${isSupabaseMode ? " is-connected" : ""}`}>
              {pendingSyncCount > 0 ? "Saving…" : isSupabaseMode ? activeGroup?.role ?? "Synced" : "Local"}
            </span>
            <button
              aria-current={section === "settings" ? "page" : undefined}
              aria-label="Settings"
              className="mobile-settings"
              onClick={() => navigate("settings")}
              title="Settings"
              type="button"
            >
              <Settings2 size={18} />
            </button>
          </div>
        </header>
        <header className="topbar">
          <div className="crumbs">
            <button className="crumb-home" onClick={() => navigate("dashboard")} type="button">SmashTrack</button>
            <ChevronRight size={13} />
            <strong>{sectionLabel}</strong>
          </div>
          <div className="topbar-actions">
            <span className="date-label">{pendingSyncCount > 0 ? "Saving changes…" : workspaceLabel}</span>
            <span className="avatar-small" aria-label={bootstrap.user?.email ?? "Organizer"}>{avatarInitials}</span>
          </div>
        </header>

        <main className="page-content">
          {!isOnline && (
            <div className="offline-banner" role="status">
              <WifiOff size={16} />
              <span>You’re offline. Reconnect to sync changes with your group.</span>
            </div>
          )}
          {storageError && isSupabaseMode && (
            <p className="form-error" role="alert">{storageError}</p>
          )}
          {section === "dashboard" && (
            <DashboardPage
              activePlayerCount={activePlayers.length}
              canManage={canManage}
              onCreateSession={openSessionCreate}
              onNavigate={navigate}
              onOpenSession={openSession}
              bettingPayments={bettingPayments}
              matches={matches}
              players={players}
              sessions={sessions}
            />
          )}
          {section === "players" && (
            <PlayersPage
              activePlayerCount={activePlayers.length}
              canManage={canManage}
              filteredPlayers={filteredPlayers}
              matches={matches}
              mode={bootstrap.mode}
              players={players}
              onAddPlayer={openAddPlayer}
              onEditPlayer={openEditPlayer}
              onRequestDeletePlayer={requestDeletePlayer}
              onGoToSessions={() => navigate("sessions")}
              storageError={storageError}
              bettingPayments={bettingPayments}
              sessions={sessions}
              search={search}
              setSearch={setSearch}
            />
          )}
          {section === "sessions" && (
            <SessionsPage
              activePlayers={activePlayers}
              canManage={canManage}
              matches={matches}
              mode={bootstrap.mode}
              onAddPlayer={openAddPlayer}
              onCreateSession={openSessionCreate}
              onEditPlayer={openEditPlayer}
              onEditSession={openSessionEdit}
              onSelectSession={setSelectedSessionId}
              onRequestDeletePlayer={requestDeletePlayer}
              onEndSession={endSession}
              onDeleteSession={deleteSession}
              onNotify={showToast}
              onRecordCourtPayment={recordCourtPayment}
              onResolveMatch={resolveSessionMatch}
              onSaveSession={saveSession}
              onStartMatch={startSessionMatch}
              onUpdateStatus={updateSessionStatus}
              players={players}
              selectedSessionId={selectedSessionId}
              sessions={sessions}
            />
          )}
          {section === "matches" && (
            <MatchesPage
              canManage={canManage}
              matches={matches}
              mode={bootstrap.mode}
              onDeleteMatch={deleteMatch}
              onGoToSessions={() => navigate("sessions")}
              onNotify={showToast}
              onUpdateMatch={saveMatch}
              players={players}
              sessions={sessions}
            />
          )}
          {section === "settlement" && (
            <SettlementPage
              bettingPayments={bettingPayments}
              canManage={canManage}
              matches={matches}
              mode={bootstrap.mode}
              onGoToSessions={() => navigate("sessions")}
              onNotify={showToast}
              onRecordBettingPayment={recordBettingPayment}
              onRecordCourtPayment={recordCourtPayment}
              players={players}
              sessions={sessions}
            />
          )}
          {section === "settings" && (
            <SettingsPage
              activeGroup={activeGroup}
              groups={bootstrap.groups}
              members={bootstrap.data.members}
              mode={bootstrap.mode}
              onNotify={showToast}
              onOpenGroupSetup={() => setShowGroupSetup(true)}
              onRegenerateInviteCode={regenerateInviteCode}
              onRemoveMember={removeMember}
              onSelectGroup={handleSelectGroup}
              onSignOut={handleSignOut}
              onUpdateMemberRole={updateMemberRole}
              playerCount={players.length}
              user={bootstrap.user}
            />
          )}
        </main>
      </div>

      <nav className="mobile-nav" aria-label="Primary navigation">
        {primaryNavigation.map(({ id, label, icon: Icon }) => (
          <button
            aria-current={section === id ? "page" : undefined}
            className={`mobile-nav-item${section === id ? " active" : ""}`}
            key={id}
            onClick={() => navigate(id)}
            type="button"
          >
            <Icon size={20} strokeWidth={1.9} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {isPlayerDialogOpen && (
        <PlayerFormDialog
          editingPlayerId={editingPlayerId}
          formError={formError}
          isActive={playerIsActive}
          onChangeIsActive={setPlayerIsActive}
          onChangeName={setPlayerName}
          onChangeSkillRating={setSkillRating}
          onClose={() => setIsPlayerDialogOpen(false)}
          onSubmit={savePlayer}
          playerName={playerName}
          skillRating={skillRating}
        />
      )}

      {sessionEditorOpen && (
        <SessionEditorModal
          activePlayers={activePlayers}
          bookerName={sessionBookerName}
          draft={sessionEditorDraft}
          editingSession={sessionEditingRecord}
          error={sessionEditorError}
          onChangeBookerName={setSessionBookerName}
          onClose={closeSessionEditor}
          onContinueWithBooker={continueWithSessionBooker}
          onPickExistingBooker={pickExistingBooker}
          onSave={saveSessionEditor}
          onSelectBookerId={selectSessionBookerId}
          onUpdateDraft={updateSessionDraft}
          step={sessionEditorStep}
        />
      )}

      {playerPendingDeletion && (
        <DeletePlayerDialog
          blocker={playerDeleteBlocker}
          error={playerDeleteError}
          onClose={clearDeletePlayerDialog}
          onConfirm={confirmDeletePlayer}
          player={playerPendingDeletion}
        />
      )}

      <ToastViewport onDismiss={dismissToast} toasts={toasts} />
    </div>
  );
}
