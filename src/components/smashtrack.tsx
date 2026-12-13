"use client";

import {
  BadgeIndianRupee,
  CalendarDays,
  ChevronRight,
  Trophy,
  RefreshCw,
  Settings2,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { AnimatePresence, MotionConfig, motion, useMotionValue, type Variants } from "motion/react";
import { useMemo, useState, type FormEvent } from "react";
import AuthScreen from "@/components/auth-screen";
import EdgeSwipeBack from "@/components/edge-swipe-back";
import PullToRefresh from "@/components/pull-to-refresh";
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
import LeaderboardPage from "@/components/leaderboard-page";
import SettlementPage from "@/components/settlement-page";
import ThemeToggle from "@/components/theme-toggle";
import ToastViewport from "@/components/toast-viewport";
import { Brand, type Section } from "@/components/ui-primitives";
import { useAppRoute } from "@/hooks/use-app-route";
import { useToast } from "@/hooks/use-toast";
import { useWorkspaceActions } from "@/hooks/use-workspace-actions";
import { useWorkspaceSync } from "@/hooks/use-workspace-sync";
import {
  buildDefaultSessionName,
  generateSummaryCode,
  parseRupeesToPaise,
  sessionSchema,
  shiftEndTimePreservingDuration,
  type BadmintonSession,
} from "@/lib/finance";
import {
  type AppRoute,
  type SessionMatchRouteView,
} from "@/lib/navigation";
import { getPlayerInitials, type Player } from "@/lib/players";
import { springs } from "@/lib/motion";
import { parentRoute, routeFrameKey } from "@/lib/route-motion";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { WorkspaceBootstrap } from "@/lib/workspace-types";

const primaryNavigation: { id: "sessions" | "players" | "leaderboard" | "settlement"; label: string; icon: LucideIcon }[] = [
  { id: "sessions", label: "Sessions", icon: CalendarDays },
  { id: "players", label: "Players", icon: UsersRound },
  { id: "leaderboard", label: "Ranks", icon: Trophy },
  { id: "settlement", label: "Settle", icon: BadgeIndianRupee },
];

/** Pages slide in from the side they are "deeper" in, and fade when switching between unrelated screens. */
const pageVariants: Variants = {
  enter: (direction: number) => ({ opacity: 0, x: direction * 36, y: direction === 0 ? 10 : 0 }),
  center: { opacity: 1, x: 0, y: 0, transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] } },
  exit: (direction: number) => ({
    opacity: 0,
    x: direction * -24,
    y: direction === 0 ? -6 : 0,
    transition: { duration: 0.13, ease: "easeIn" },
  }),
};

export default function SmashTrack({
  initialBootstrap,
  initialRoute,
}: {
  initialBootstrap: WorkspaceBootstrap;
  initialRoute?: AppRoute;
}) {
  const { toasts, showToast, dismissToast } = useToast();
  const {
    bootstrap,
    pendingSyncCount,
    storageError,
    patchWorkspaceData,
    refreshWorkspace,
    queueGroupSync,
    dropQueuedByKey,
    waitForQueueToDrain,
  } = useWorkspaceSync(initialBootstrap, showToast);

  const activeGroup = bootstrap.activeGroup;
  const canManage = activeGroup?.role === "organizer" || activeGroup?.role === "recorder";

  const { players, sessions, matches, bettingPayments } = bootstrap.data;

  const [search, setSearch] = useState("");
  const { route, pageDirection, commitRoute, goBack } = useAppRoute(initialRoute, () => setSearch(""));
  const swipeOffset = useMotionValue(0);
  const backRoute = parentRoute(route);
  const section = route.section === "dashboard" ? "sessions" : route.section;
  const selectedSessionId = route.section === "sessions" ? route.sessionId : null;
  // Session, match and player-log screens have their own Back bar, so the app header steps aside on phones.
  const isDetailRoute = Boolean(selectedSessionId) || (route.section === "players" && Boolean(route.playerId));
  const selectedMatchView = route.section === "sessions" ? route.matchView : null;
  const selectedSessionPlayerId = route.section === "sessions" ? route.playerViewId : null;
  const selectedGlobalPlayerId = route.section === "players" ? route.playerId : null;
  const [isPlayerDialogOpen, setIsPlayerDialogOpen] = useState(false);
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null);
  const [playerPendingDeletion, setPlayerPendingDeletion] = useState<Player | null>(null);
  const [playerDeleteBlocker, setPlayerDeleteBlocker] = useState("");
  const [playerDeleteError, setPlayerDeleteError] = useState("");
  const [playerDialogDefaults, setPlayerDialogDefaults] = useState({ name: "", isActive: true });

  const [sessionEditorOpen, setSessionEditorOpen] = useState(false);
  const [sessionEditorStep, setSessionEditorStep] = useState<"booker" | "details">("booker");
  const [sessionEditingRecord, setSessionEditingRecord] = useState<BadmintonSession | null>(null);
  const [sessionEditorDraft, setSessionEditorDraft] = useState<SessionDraft | null>(null);
  const [sessionEditorError, setSessionEditorError] = useState("");
  const [sessionBookerName, setSessionBookerName] = useState("");

  const {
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
  } = useWorkspaceActions({
    canManage,
    activeGroup,
    players,
    sessions,
    matches,
    bettingPayments,
    patchWorkspaceData,
    queueGroupSync,
    dropQueuedByKey,
    onSessionRemoved: (sessionId) => {
      if (selectedSessionId === sessionId) {
        commitRoute({ section: "sessions", sessionId: null, matchView: null, playerViewId: null }, "replace");
      }
    },
  });

  const activePlayers = useMemo(() => players.filter((player) => player.isActive), [players]);
  const playedPlayerIds = useMemo(() => {
    const ids = new Set<string>();
    if (!sessionEditingRecord) return ids;
    for (const match of matches) {
      if (match.sessionId !== sessionEditingRecord.id || match.status === "abandoned") continue;
      for (const id of [...match.teamAPlayerIds, ...match.teamBPlayerIds]) ids.add(id);
    }
    return ids;
  }, [matches, sessionEditingRecord]);
  const filteredPlayers = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return players
      .filter((player) => !query || player.name.toLocaleLowerCase().includes(query))
      .sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name));
  }, [players, search]);

  const sectionLabel = section === "settings"
    ? "Settings"
    : section === "matches"
      ? "Match History"
      : primaryNavigation.find((item) => item.id === section)?.label ?? "Home";

  async function handleSignOut() {
    await waitForQueueToDrain();
    const supabase = createSupabaseBrowserClient(bootstrap.supabaseConfig);
    await supabase.auth.signOut();
    commitRoute({ section: "sessions", sessionId: null, matchView: null, playerViewId: null }, "replace");
    await refreshWorkspace(null);
  }

  if (!bootstrap.supabaseConfig) {
    return (
      <main className="app-shell">
        <div className="local-notice" role="alert">
          <span>
            <strong>Supabase is not configured.</strong> Set <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
            <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> in <code>.env.local</code> (run <code>supabase start</code> for a local one), then restart.
          </span>
        </div>
      </main>
    );
  }

  if (!bootstrap.user) {
    return (
      <>
        <AuthScreen
          onAuthenticated={() => refreshWorkspace(null)}
          supabaseConfig={bootstrap.supabaseConfig}
        />
        <ToastViewport onDismiss={dismissToast} toasts={toasts} />
      </>
    );
  }

  function openAddPlayer() {
    if (!canManage) return;
    setEditingPlayerId(null);
    setPlayerDialogDefaults({ name: "", isActive: true });
    setIsPlayerDialogOpen(true);
  }

  function openEditPlayer(player: Player) {
    if (!canManage) return;
    setEditingPlayerId(player.id);
    setPlayerDialogDefaults({ name: player.name, isActive: player.isActive });
    setIsPlayerDialogOpen(true);
  }

  function savePlayer(draft: { name: string; isActive: boolean }): boolean {
    if (!activeGroup) return false;
    const groupId = activeGroup.id;
    const targetPlayerId = editingPlayerId;
    if (targetPlayerId) {
      patchWorkspaceData((data) => ({
        ...data,
        players: data.players.map((player) => player.id === targetPlayerId
          ? { ...player, name: draft.name, isActive: draft.isActive }
          : player),
      }));
      queueGroupSync(
        groupId,
        { url: `/api/players/${targetPlayerId}`, method: "PATCH", body: {
            groupId,
            name: draft.name,
            isActive: draft.isActive,
          } },
        `player:${targetPlayerId}`,
      );
      showToast(`Updated ${draft.name}.`);
    } else {
      const newPlayer: Player = {
        id: crypto.randomUUID(),
        name: draft.name,
        isActive: true,
        createdAt: new Date().toISOString(),
      };
      patchWorkspaceData((data) => ({
        ...data,
        players: [...data.players, newPlayer],
      }));
      queueGroupSync(groupId, { url: "/api/players", method: "POST", body: {
          id: newPlayer.id,
          groupId,
          name: newPlayer.name,
        } });
      showToast(`Added ${newPlayer.name}.`);
    }
    setIsPlayerDialogOpen(false);
    return true;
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

    if (!activeGroup) return;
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

    queueGroupSync(groupId, { url: `/api/players/${targetPlayer.id}`, method: "DELETE", body: { groupId } });
    clearDeletePlayerDialog();
    showToast(hasHistory ? `Archived ${targetPlayer.name}.` : `Removed ${targetPlayer.name}.`, "info");
    return;
  }

  function navigate(nextSection: Section) {
    if (nextSection === "sessions" || nextSection === "dashboard") {
      commitRoute({ section: "sessions", sessionId: null, matchView: null, playerViewId: null });
      return;
    }
    if (nextSection === "players") {
      commitRoute({ section: "players", playerId: null });
      return;
    }
    commitRoute({ section: nextSection });
  }

  function setSessionMatchView(view: SessionMatchRouteView, historyMode: "push" | "replace" = "push") {
    if (!selectedSessionId) return;
    commitRoute(
      { section: "sessions", sessionId: selectedSessionId, matchView: view, playerViewId: null },
      historyMode,
    );
  }

  function setSessionPlayerView(playerId: string | null) {
    if (!selectedSessionId) return;
    commitRoute(
      { section: "sessions", sessionId: selectedSessionId, matchView: null, playerViewId: playerId },
    );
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
    setSessionEditorDraft((current) => {
      if (!current) return current;
      if (key === "startTime" && typeof value === "string") {
        return {
          ...current,
          startTime: value,
          endTime: shiftEndTimePreservingDuration(current.startTime, current.endTime, value),
        };
      }
      return { ...current, [key]: value };
    });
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
    setSessionEditorDraft(createSessionDraft(player.id, activePlayers.map((item) => item.id)));
    setSessionEditorStep("details");
    setSessionEditorError("");
  }

  function continueWithSessionBooker(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const res = addInlinePlayer(sessionBookerName);
    if (!res.ok) {
      setSessionEditorError(res.error);
      return;
    }
    const booker = res.player;
    const defaultIds = [...activePlayers.map((item) => item.id), booker.id];
    setSessionEditorDraft(createSessionDraft(booker.id, defaultIds));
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
      name: draft.name.trim() || buildDefaultSessionName(draft.sessionDate, draft.startTime),
      sessionDate: draft.sessionDate,
      startTime: draft.startTime,
      endTime: draft.endTime,
      courtCostPaise,
      bookedByPlayerId: draft.bookedByPlayerId,
      defaultBetPaise,
      status: editingSession?.status ?? "scheduled",
      summaryCode: editingSession?.summaryCode ?? generateSummaryCode(),
      playerIds: draft.playerIds,
      playersConfirmed: editingSession?.playersConfirmed ?? draft.playerIds.length >= 2,
      workflowStep: editingSession?.workflowStep ?? (draft.playerIds.length >= 2 ? "teams" : "players"),
      lastMatchFormat: editingSession?.lastMatchFormat ?? "2v2",
      draftTeamAPlayerIds: (editingSession?.draftTeamAPlayerIds ?? []).filter((id) => draft.playerIds.includes(id)),
      draftTeamBPlayerIds: (editingSession?.draftTeamBPlayerIds ?? []).filter((id) => draft.playerIds.includes(id)),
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
    commitRoute({ section: "sessions", sessionId: parsedSession.data.id, matchView: null, playerViewId: null });
    showToast(editingSession ? `Updated “${parsedSession.data.name}”.` : `Created “${parsedSession.data.name}”.`);
  }

  const workspaceLabel = activeGroup
    ? activeGroup.name
    : "Organizer workspace";

  const avatarInitials = bootstrap.user?.email
    ? getPlayerInitials(bootstrap.user.email.split("@")[0].replace(/[._-]+/g, " ")) || "ST"
    : "ST";
  const isInsideSession = (section === "sessions" && sessions.some((item) => item.id === selectedSessionId))
    || (section === "players" && selectedGlobalPlayerId !== null && players.some((p) => p.id === selectedGlobalPlayerId));

  return (
    <MotionConfig reducedMotion="user">
    <div className={`app-frame${isInsideSession ? " is-session-focused" : ""}`}>
      <aside className="sidebar" aria-label="Main navigation">
        <Brand onClick={() => navigate("sessions")} />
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
          <div className="local-chip is-connected">
            <span />
            {pendingSyncCount > 0 ? "Saving…" : activeGroup?.name ?? "Synced"}
          </div>
        </div>
      </aside>

      <div className="workspace">
        <header className={`mobile-header${isDetailRoute ? " is-detail" : ""}`}>
          <Brand onClick={() => navigate("sessions")} />
          <div className="mobile-header-actions">
            {pendingSyncCount > 0 && (
              <span className="mobile-local is-connected">Saving…</span>
            )}
            <ThemeToggle className="mobile-settings" />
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
            <button className="crumb-home" onClick={() => navigate("sessions")} type="button">SmashTrack</button>
            <ChevronRight size={13} />
            <strong>{sectionLabel}</strong>
          </div>
          <div className="topbar-actions">
            <span className="date-label">{pendingSyncCount > 0 ? "Saving changes…" : workspaceLabel}</span>
            <ThemeToggle />
            <span className="avatar-small" aria-label={bootstrap.user?.email ?? "Organizer"}>{avatarInitials}</span>
          </div>
        </header>

        <main className="page-content">
          {storageError && (
            <div className="server-error-banner" role="alert">
              <span>{storageError}</span>
              <button
                className="retry-sync-btn"
                onClick={() => void refreshWorkspace(activeGroup?.id)}
                type="button"
              >
                <RefreshCw size={12} />Retry
              </button>
            </div>
          )}
          <motion.div style={{ x: swipeOffset }}>
          <AnimatePresence custom={pageDirection} mode="wait">
            <motion.div
              animate="center"
              className="route-motion-frame"
              custom={pageDirection}
              exit="exit"
              initial="enter"
              key={routeFrameKey(route)}
              variants={pageVariants}
            >
          {section === "players" && (
            <PlayersPage
              activePlayerCount={activePlayers.length}
              canManage={canManage}
              filteredPlayers={filteredPlayers}
              matches={matches}
              players={players}
              selectedPlayerId={selectedGlobalPlayerId}
              onAddPlayer={openAddPlayer}
              onEditPlayer={openEditPlayer}
              onRequestDeletePlayer={requestDeletePlayer}
              onSelectPlayer={(playerId) => (playerId ? commitRoute({ section: "players", playerId }) : goBack(backRoute))}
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
              bettingPayments={bettingPayments}
              canManage={canManage}
              matchView={selectedMatchView}
              matches={matches}
              onAddInlinePlayer={addInlinePlayer}
              onAddPlayer={openAddPlayer}
              onChangeMatchView={setSessionMatchView}
              onChangePlayerView={setSessionPlayerView}
              onCreateSession={openSessionCreate}
              onDeleteMatch={deleteMatch}
              onEditPlayer={openEditPlayer}
              onEditSession={openSessionEdit}
              onOpenMatch={(sessionId, matchId) => commitRoute({ section: "sessions", sessionId, matchView: { mode: "match", matchId }, playerViewId: null })}
              onSelectSession={(id) => commitRoute({ section: "sessions", sessionId: id, matchView: null, playerViewId: null })}
              playerViewId={selectedSessionPlayerId}
              onRequestDeletePlayer={requestDeletePlayer}
              onEndSession={endSession}
              onDeleteSession={deleteSession}
              onDeleteSummary={deleteSessionSummary}
              onNotify={showToast}
              onRecordCourtPayment={recordCourtPayment}
              onRecordSettlement={recordBettingPayment}
              onResolveMatch={resolveSessionMatch}
              onSaveSession={saveSession}
              onStartMatch={startSessionMatch}
              onUndoCourtPayment={undoCourtPayment}
              onUndoSettlement={undoSettlement}
              onUpdateMatch={saveMatch}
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
              onDeleteMatch={deleteMatch}
              onGoToSessions={() => navigate("sessions")}
              onNotify={showToast}
              onUpdateMatch={saveMatch}
              players={players}
              sessions={sessions}
            />
          )}
          {section === "leaderboard" && (
            <LeaderboardPage
              matches={matches}
              onGoToSessions={() => navigate("sessions")}
              onSelectPlayer={(playerId) => commitRoute({ section: "players", playerId }, "push", { rememberOrigin: true })}
              players={players}
              sessions={sessions}
            />
          )}
          {section === "settlement" && (
            <SettlementPage
              bettingPayments={bettingPayments}
              canManage={canManage}
              matches={matches}
              onGoToSessions={() => navigate("sessions")}
              onNotify={showToast}
              onRecordBettingPayment={recordBettingPayment}
              onRecordCourtPayment={recordCourtPayment}
              onUndoCourtPayment={undoCourtPayment}
              onUndoSettlement={undoSettlement}
              players={players}
              sessions={sessions}
            />
          )}
          {section === "settings" && (
            <SettingsPage
              activeGroup={activeGroup}
              onSignOut={handleSignOut}
              playerCount={players.length}
              user={bootstrap.user}
            />
          )}
            </motion.div>
          </AnimatePresence>
          </motion.div>
        </main>
      </div>

      <PullToRefresh
        enabled
        onRefresh={async () => {
          const result = await refreshWorkspace(activeGroup?.id);
          if (!result.ok && result.error) showToast(result.error, "error");
        }}
      />

      <EdgeSwipeBack
        enabled={backRoute !== null}
        offset={swipeOffset}
        onBack={() => {
          goBack(backRoute);
        }}
      />

      <AnimatePresence initial={false}>
      {!isInsideSession && (
        <motion.nav
          animate={{ y: 0 }}
          aria-label="Primary navigation"
          className="mobile-nav"
          exit={{ y: "100%" }}
          initial={{ y: "100%" }}
          key="primary-nav"
          transition={springs.sheet}
        >
          {primaryNavigation.map(({ id, label, icon: Icon }) => {
            const active = section === id;
            return (
              <button
                aria-current={active ? "page" : undefined}
                className={`mobile-nav-item${active ? " active" : ""}`}
                key={id}
                onClick={() => navigate(id)}
                type="button"
              >
                {active && (
                  <motion.span
                    className="mobile-nav-active-bg"
                    layoutId="mobile-nav-pill"
                    transition={{ damping: 30, stiffness: 420, type: "spring" }}
                  />
                )}
                <motion.span
                  animate={active ? { scale: [1, 1.28, 1] } : { scale: 1 }}
                  style={{ display: "inline-flex" }}
                  transition={{ duration: 0.32, ease: "easeOut" }}
                >
                  <Icon size={20} strokeWidth={1.9} />
                </motion.span>
                <span>{label}</span>
              </button>
            );
          })}
        </motion.nav>
      )}
      </AnimatePresence>

      <AnimatePresence>
      {isPlayerDialogOpen && (
        <PlayerFormDialog
          editingPlayerId={editingPlayerId}
          initialIsActive={playerDialogDefaults.isActive}
          initialName={playerDialogDefaults.name}
          key={editingPlayerId ?? "new-player"}
          onClose={() => setIsPlayerDialogOpen(false)}
          onSave={savePlayer}
        />
      )}
      </AnimatePresence>

      {sessionEditorOpen && (
        <SessionEditorModal
          activePlayers={activePlayers}
          playedPlayerIds={playedPlayerIds}
          bookerName={sessionBookerName}
          draft={sessionEditorDraft}
          editingSession={sessionEditingRecord}
          error={sessionEditorError}
          onAddInlinePlayer={addInlinePlayer}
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

      <AnimatePresence>
      {playerPendingDeletion && (
        <DeletePlayerDialog
          blocker={playerDeleteBlocker}
          error={playerDeleteError}
          onClose={clearDeletePlayerDialog}
          onConfirm={confirmDeletePlayer}
          player={playerPendingDeletion}
        />
      )}
      </AnimatePresence>

      <ToastViewport onDismiss={dismissToast} toasts={toasts} />
    </div>
    </MotionConfig>
  );
}
