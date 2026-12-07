"use client";

import {
  Activity,
  ArrowRight,
  BadgeIndianRupee,
  CalendarDays,
  Check,
  ChevronRight,
  CirclePlus,
  ClipboardList,
  LayoutDashboard,
  Pencil,
  Search,
  Settings2,
  ShieldAlert,
  Shuttlecock,
  Trash2,
  Trophy,
  UsersRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { z } from "zod";
import { useMemo, useState, useSyncExternalStore, type FormEvent } from "react";
import { createLocalStore } from "@/lib/local-store";
import MatchesPage from "@/components/matches-page";
import PlayerSelect from "@/components/player-select";
import SessionDatePicker from "@/components/session-date-picker";
import SessionTimePicker from "@/components/session-time-picker";
import SettlementPage from "@/components/settlement-page";
import SessionWorkflow from "@/components/session-workflow";
import {
  formatPaise,
  canDeleteSession,
  parseRupeesToPaise,
  sessionsSchema,
  splitCourtCost,
  type BadmintonSession,
  type SessionStatus,
} from "@/lib/finance";
import {
  matchesSchema,
  type MatchRecord,
} from "@/lib/matches";
import {
  bettingPaymentsSchema,
  getBettingBalances,
  getNetBettingSuggestions,
  type BettingPayment,
} from "@/lib/settlement";
import { calculatePlayerStatistics, getLeaderboards } from "@/lib/statistics";
import { skillDescriptions, skillNames } from "@/lib/player-skills";

const playerSchema = z.object({
  name: z.string().trim().min(2, "Enter at least 2 characters.").max(40, "Name must be 40 characters or fewer."),
  skillRating: z.number().int().min(1).max(5),
});

type Player = {
  id: string;
  name: string;
  skillRating: number;
  isActive: boolean;
  createdAt: string;
};

const playersSchema = z.array(z.object({
  id: z.string(),
  name: z.string(),
  skillRating: z.number().int().min(1).max(5),
  isActive: z.boolean(),
  createdAt: z.string(),
}));

const playersStore = createLocalStore("smashtrack.players.v1", playersSchema, [] as Player[]);
const sessionsStore = createLocalStore("smashtrack.sessions.v1", sessionsSchema, [] as BadmintonSession[]);
const matchesStore = createLocalStore("smashtrack.matches.v1", matchesSchema, [] as MatchRecord[]);
const bettingPaymentsStore = createLocalStore("smashtrack.betting-payments.v1", bettingPaymentsSchema, [] as BettingPayment[]);

type Section = "dashboard" | "players" | "sessions" | "matches" | "settlement" | "settings";

const primaryNavigation: { id: "dashboard" | "players" | "sessions" | "matches" | "settlement"; label: string; icon: LucideIcon }[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "players", label: "Players", icon: UsersRound },
  { id: "sessions", label: "Sessions", icon: CalendarDays },
  { id: "matches", label: "Matches", icon: ClipboardList },
  { id: "settlement", label: "Settlement", icon: BadgeIndianRupee },
];

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function SkillRating({ rating }: { rating: number }) {
  return (
    <span className="skill-dots" aria-label={`Skill rating ${rating} out of 5`}>
      {[1, 2, 3, 4, 5].map((value) => (
        <span className={`skill-dot${value <= rating ? " filled" : ""}`} key={value} />
      ))}
    </span>
  );
}

function Brand({ onClick }: { onClick: () => void }) {
  return (
    <button className="brand brand-button" onClick={onClick} type="button">
      <span className="brand-mark"><Activity size={18} strokeWidth={2.2} /></span>
      <span className="brand-copy">
        <strong>SmashTrack</strong>
        <span>the court, accounted for</span>
      </span>
    </button>
  );
}

export default function SmashTrack() {
  const [section, setSection] = useState<Section>("dashboard");
  const players = useSyncExternalStore(playersStore.subscribe, playersStore.getSnapshot, playersStore.getServerSnapshot);
  const sessions = useSyncExternalStore(sessionsStore.subscribe, sessionsStore.getSnapshot, sessionsStore.getServerSnapshot);
  const matches = useSyncExternalStore(matchesStore.subscribe, matchesStore.getSnapshot, matchesStore.getServerSnapshot);
  const bettingPayments = useSyncExternalStore(bettingPaymentsStore.subscribe, bettingPaymentsStore.getSnapshot, bettingPaymentsStore.getServerSnapshot);
  const [isPlayerDialogOpen, setIsPlayerDialogOpen] = useState(false);
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null);
  const [playerPendingDeletion, setPlayerPendingDeletion] = useState<Player | null>(null);
  const [playerDeleteBlocker, setPlayerDeleteBlocker] = useState("");
  const [playerDeleteError, setPlayerDeleteError] = useState("");
  const [playerName, setPlayerName] = useState("");
  const [skillRating, setSkillRating] = useState(1);
  const [formError, setFormError] = useState("");
  const [storageError, setStorageError] = useState(false);
  const [search, setSearch] = useState("");
  const [sessionEditorOpen, setSessionEditorOpen] = useState(false);
  const [sessionEditorStep, setSessionEditorStep] = useState<"booker" | "details">("booker");
  const [sessionEditingRecord, setSessionEditingRecord] = useState<BadmintonSession | null>(null);
  const [sessionEditorDraft, setSessionEditorDraft] = useState<SessionDraft | null>(null);
  const [sessionEditorError, setSessionEditorError] = useState("");
  const [sessionBookerName, setSessionBookerName] = useState("");
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);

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

  function openAddPlayer() {
    setEditingPlayerId(null);
    setPlayerName("");
    setSkillRating(1);
    setFormError("");
    setIsPlayerDialogOpen(true);
  }

  function openEditPlayer(player: Player) {
    setEditingPlayerId(player.id);
    setPlayerName(player.name);
    setSkillRating(player.skillRating);
    setFormError("");
    setIsPlayerDialogOpen(true);
  }

  function savePlayer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = playerSchema.safeParse({ name: playerName, skillRating });
    if (!result.success) {
      setFormError(result.error.issues[0]?.message ?? "Check the player details.");
      return;
    }

    try {
      if (editingPlayerId) {
        playersStore.update((current) => current.map((player) => player.id === editingPlayerId
          ? { ...player, name: result.data.name, skillRating: result.data.skillRating }
          : player));
      } else {
        playersStore.update((current) => [...current, {
          id: crypto.randomUUID(),
          name: result.data.name,
          skillRating: result.data.skillRating,
          isActive: true,
          createdAt: new Date().toISOString(),
        }]);
      }
      setStorageError(false);
    } catch {
      setFormError("This browser could not save the roster. Check available storage and try again.");
      return;
    }
    setIsPlayerDialogOpen(false);
  }

  function requestDeletePlayer(player: Player) {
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

  function confirmDeletePlayer() {
    if (!playerPendingDeletion || playerDeleteBlocker) return;
    const nextSessions = sessionsSchema.safeParse(sessions.map((session) => {
      if (session.status !== "scheduled" || session.bookedByPlayerId === playerPendingDeletion.id
        || !session.playerIds.includes(playerPendingDeletion.id)) return session;
      return {
        ...session,
        playerIds: session.playerIds.filter((playerId) => playerId !== playerPendingDeletion.id),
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
      playersStore.update((current) => current.filter((player) => player.id !== playerPendingDeletion.id));
      setStorageError(false);
      setPlayerPendingDeletion(null);
    } catch {
      try {
        sessionsStore.update(() => sessions);
        playersStore.update(() => players);
      } catch {
        setPlayerDeleteError("Could not delete this player or restore the saved data. Check browser storage and refresh.");
        setStorageError(true);
        return;
      }
      setPlayerDeleteError("Could not delete this player. Check available browser storage and try again.");
      setStorageError(true);
    }
  }

  function navigate(nextSection: Section) {
    setSection(nextSection);
    setSearch("");
    setSelectedSessionId(null);
  }

  function openSessionCreate() {
    setSessionEditingRecord(null);
    setSessionEditorDraft(null);
    setSessionEditorError("");
    setSessionBookerName("");
    setSessionEditorStep("booker");
    setSessionEditorOpen(true);
  }

  function openSessionEdit(session: BadmintonSession) {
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

  function continueWithSessionBooker(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = playerSchema.safeParse({ name: sessionBookerName, skillRating: 1 });
    if (!result.success) {
      setSessionEditorError(result.error.issues[0]?.message ?? "Enter the court booker’s name.");
      return;
    }

    const normalizedName = result.data.name.toLocaleLowerCase();
    const existingPlayer = playersStore.getSnapshot().find((player) =>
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

    try {
      if (existingPlayer && !existingPlayer.isActive) {
        playersStore.update((current) => current.map((player) =>
          player.id === existingPlayer.id ? booker : player));
      } else if (!existingPlayer) {
        playersStore.update((current) => [...current, booker]);
      }
      setStorageError(false);
    } catch {
      setSessionEditorError("Could not save the court booker. Check browser storage and try again.");
      setStorageError(true);
      return;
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
    if (!saveSession(nextSession)) {
      setSessionEditorError("The session could not be saved. Check the details and available browser storage.");
      return;
    }

    closeSessionEditor();
    setSelectedSessionId(nextSession.id);
    setSection("sessions");
  }

  function saveSession(session: BadmintonSession) {
    const result = sessionsSchema.safeParse(
      sessions.some((current) => current.id === session.id)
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

  function updateSessionStatus(sessionId: string, status: SessionStatus) {
    try {
      sessionsStore.update((current) => current.map((session) => session.id === sessionId
        ? { ...session, status }
        : session));
      return true;
    } catch {
      return false;
    }
  }

  function deleteSession(sessionId: string) {
    const session = sessions.find((item) => item.id === sessionId);
    const matchCount = matches.filter((match) => match.sessionId === sessionId).length;
    if (!session || !canDeleteSession(session, matchCount)) return false;
    try {
      sessionsStore.update((current) => current.filter((item) => item.id !== sessionId));
      return true;
    } catch {
      return false;
    }
  }

  function recordCourtPayment(sessionId: string, fromPlayerId: string, amountPaise: number) {
    const session = sessions.find((current) => current.id === sessionId);
    if (!session || !Number.isSafeInteger(amountPaise) || amountPaise <= 0) return false;
    const shares = splitCourtCost(session.courtCostPaise, session.playerIds);
    const alreadyPaid = session.courtPayments
      .filter((payment) => payment.fromPlayerId === fromPlayerId)
      .reduce((total, payment) => total + payment.amountPaise, 0);
    if (alreadyPaid + amountPaise > (shares[fromPlayerId] ?? 0)) return false;

    try {
      sessionsStore.update((current) => current.map((item) => item.id === sessionId
        ? {
          ...item,
          courtPayments: [...item.courtPayments, {
            id: crypto.randomUUID(),
            fromPlayerId,
            toPlayerId: item.bookedByPlayerId,
            amountPaise,
            createdAt: new Date().toISOString(),
          }],
        }
        : item));
      return true;
    } catch {
      return false;
    }
  }

  function saveMatch(match: MatchRecord) {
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

  function deleteMatch(matchId: string) {
    try {
      matchesStore.update((current) => current.filter((match) => match.id !== matchId));
      return true;
    } catch {
      return false;
    }
  }

  function persistSessionMatch(sessionId: string, match: MatchRecord, resultStatus: SessionStatus, workflowStep: BadmintonSession["workflowStep"]) {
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

  function startSessionMatch(sessionId: string, match: MatchRecord) {
    const session = sessions.find((item) => item.id === sessionId);
    if (!session || session.status === "completed" || session.status === "cancelled") return false;
    if (match.status !== "in_progress" || match.winningTeam !== null) return false;
    if (matches.some((item) => item.sessionId === sessionId && item.status === "in_progress")) return false;
    if (matches.some((item) => item.sessionId === sessionId && item.matchNumber === match.matchNumber)) return false;
    const matchPlayers = [...match.teamAPlayerIds, ...match.teamBPlayerIds];
    if (matchPlayers.some((playerId) => !session.playerIds.includes(playerId))) return false;
    return persistSessionMatch(sessionId, match, "active", "result");
  }

  function resolveSessionMatch(sessionId: string, match: MatchRecord) {
    const existing = matches.find((item) => item.id === match.id && item.sessionId === sessionId);
    if (!existing || existing.status !== "in_progress" || (match.status !== "completed" && match.status !== "abandoned")) return false;
    return persistSessionMatch(sessionId, match, "active", "next_match");
  }

  function endSession(sessionId: string) {
    if (matches.some((match) => match.sessionId === sessionId && match.status === "in_progress")) return false;
    const session = sessions.find((item) => item.id === sessionId);
    if (!session) return false;
    return saveSession({ ...session, status: "completed", workflowStep: "summary" });
  }

  function recordBettingPayment(fromPlayerId: string, toPlayerId: string, amountPaise: number) {
    const suggested = getNetBettingSuggestions(matches, bettingPayments)
      .find((payment) => payment.fromPlayerId === fromPlayerId && payment.toPlayerId === toPlayerId);
    if (!suggested || !Number.isSafeInteger(amountPaise) || amountPaise <= 0 || amountPaise > suggested.amountPaise) return false;
    const result = bettingPaymentsSchema.safeParse([...bettingPayments, {
      id: crypto.randomUUID(),
      fromPlayerId,
      toPlayerId,
      amountPaise,
      createdAt: new Date().toISOString(),
    }]);
    if (!result.success) return false;
    try {
      bettingPaymentsStore.update(() => result.data);
      return true;
    } catch {
      return false;
    }
  }

  return (
    <div className="app-frame">
      <aside className="sidebar" aria-label="Main navigation">
        <Brand onClick={() => navigate("dashboard")} />
        <nav className="nav-group">
          <p className="nav-caption">Workspace</p>
          {primaryNavigation.map(({ id, label, icon: Icon }) => (
            <button
              aria-current={section === id ? "page" : undefined}
              className={`nav-item${section === id ? " active" : ""}`}
              key={id}
              onClick={() => navigate(id)}
              type="button"
            >
              <Icon size={17} strokeWidth={1.8} />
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
            <Settings2 size={17} strokeWidth={1.8} />
            <span>Settings</span>
          </button>
          <div className="local-chip"><span />Local development mode</div>
        </div>
      </aside>

      <div className="workspace">
        <header className="mobile-header">
          <Brand onClick={() => navigate("dashboard")} />
          <div className="mobile-header-actions">
            <span className="mobile-local">Local mode</span>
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
          <div className="crumbs"><button className="crumb-home" onClick={() => navigate("dashboard")} type="button">SmashTrack</button><ChevronRight size={13} /><strong>{sectionLabel}</strong></div>
          <div className="topbar-actions">
            <span className="date-label">Organizer workspace</span>
            <span className="avatar-small" aria-label="Organizer">ST</span>
          </div>
        </header>

        <main className="page-content">
          {section === "dashboard" && (
            <Dashboard
              activePlayerCount={activePlayers.length}
              onCreateSession={openSessionCreate}
              onNavigate={navigate}
              bettingPayments={bettingPayments}
              matches={matches}
              players={players}
              sessions={sessions}
            />
          )}
          {section === "players" && (
            <PlayersPage
              activePlayerCount={activePlayers.length}
              filteredPlayers={filteredPlayers}
              matches={matches}
              players={players}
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
              matches={matches}
              onAddPlayer={openAddPlayer}
              onCreateSession={openSessionCreate}
              onEditPlayer={openEditPlayer}
              onEditSession={openSessionEdit}
              onSelectSession={setSelectedSessionId}
              onRequestDeletePlayer={requestDeletePlayer}
              onEndSession={endSession}
              onDeleteSession={deleteSession}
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
              matches={matches}
              onDeleteMatch={deleteMatch}
              onGoToSessions={() => navigate("sessions")}
              onUpdateMatch={saveMatch}
              players={players}
              sessions={sessions}
            />
          )}
          {section === "settlement" && (
            <SettlementPage
              bettingPayments={bettingPayments}
              matches={matches}
              onGoToSessions={() => navigate("sessions")}
              onRecordBettingPayment={recordBettingPayment}
              onRecordCourtPayment={recordCourtPayment}
              players={players}
              sessions={sessions}
            />
          )}
          {section === "settings" && <SettingsPage playerCount={players.length} />}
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
            <Icon size={19} strokeWidth={1.8} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {isPlayerDialogOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setIsPlayerDialogOpen(false);
          }}
        >
          <section aria-labelledby="player-dialog-title" aria-modal="true" className="modal" role="dialog">
            <div className="modal-heading">
              <div>
                <h2 id="player-dialog-title">{editingPlayerId ? "Edit player" : "Add a player"}</h2>
                <p>Add someone to your roster and choose a skill level to help balance teams.</p>
              </div>
              <button aria-label="Close dialog" className="icon-button" onClick={() => setIsPlayerDialogOpen(false)} type="button">
                <X size={17} />
              </button>
            </div>
            <form onSubmit={savePlayer}>
              <div className="field">
                <label htmlFor="player-name">Player name</label>
                <input
                  autoFocus
                  autoComplete="off"
                  id="player-name"
                  maxLength={40}
                  onChange={(event) => setPlayerName(event.target.value)}
                  placeholder="Type a name"
                  value={playerName}
                />
              </div>
              <div className="field">
                <label htmlFor="player-rating">Skill level</label>
                <select id="player-rating" onChange={(event) => setSkillRating(Number(event.target.value))} value={skillRating}>
                  {[1, 2, 3, 4, 5].map((rating) => (
                    <option key={rating} value={rating}>{rating} · {skillNames[rating]}</option>
                  ))}
                </select>
                <span className="field-hint">Choose a level that best describes their current play.</span>
              </div>
              {formError && <p className="form-error" role="alert">{formError}</p>}
              <div className="modal-actions">
                <button className="button button-secondary" onClick={() => setIsPlayerDialogOpen(false)} type="button">Cancel</button>
                <button className="button button-primary" type="submit">
                  <Check size={15} />{editingPlayerId ? "Save changes" : "Add player"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {sessionEditorOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) closeSessionEditor();
        }}>
          <section aria-labelledby="session-dialog-title" aria-modal="true" className="modal session-modal" role="dialog">
            {sessionEditorStep === "booker" ? (
              <>
                <div className="modal-heading">
                  <div>
                    <p className="eyebrow">STEP 1 OF 2 · COURT BOOKING</p>
                    <h2 id="session-dialog-title">Who booked the court?</h2>
                    <p>If they’re new, we’ll add them to your player list.</p>
                  </div>
                  <button aria-label="Close dialog" className="icon-button" onClick={closeSessionEditor} type="button"><X size={17} /></button>
                </div>
                <form onSubmit={continueWithSessionBooker}>
                  <div className="field">
                    <label htmlFor="session-booker-name">Court booked by</label>
                    <input
                      autoComplete="name"
                      autoFocus
                      id="session-booker-name"
                      maxLength={40}
                      onChange={(event) => setSessionBookerName(event.target.value)}
                      placeholder="Enter the booker’s name"
                      value={sessionBookerName}
                    />
                    <span className="field-hint">We’ll reuse an existing player with the same name.</span>
                  </div>
                  {sessionEditorError && <p className="form-error" role="alert">{sessionEditorError}</p>}
                  <div className="modal-actions">
                    <button className="button button-secondary" onClick={closeSessionEditor} type="button">Cancel</button>
                    <button className="button button-primary" type="submit"><ArrowRight size={15} />Continue</button>
                  </div>
                </form>
              </>
            ) : sessionEditorDraft && (
              <>
                <div className="modal-heading">
                  <div>
                    <p className="eyebrow">STEP 2 OF 2 · SESSION DETAILS</p>
                    <h2 id="session-dialog-title">{sessionEditingRecord ? "Edit session" : "Create a session"}</h2>
                    <p>Set the date, time, court cost, and default match amount.</p>
                  </div>
                  <button aria-label="Close dialog" className="icon-button" onClick={closeSessionEditor} type="button"><X size={17} /></button>
                </div>
                <form onSubmit={saveSessionEditor}>
                  <div className="field">
                    <label htmlFor="session-name">Session name <span className="field-hint">Optional</span></label>
                    <input id="session-name" maxLength={80} onChange={(event) => updateSessionDraft("name", event.target.value)} placeholder="Sunday Badminton" value={sessionEditorDraft.name} />
                  </div>
                  <div className="session-form-grid">
                    <div className="field">
                      <label htmlFor="session-date">Date</label>
                      <SessionDatePicker id="session-date" onChange={(date) => updateSessionDraft("sessionDate", date)} value={sessionEditorDraft.sessionDate} />
                    </div>
                    <div className="field">
                      <label htmlFor="session-booker">Court booked by</label>
                      <PlayerSelect
                        ariaLabel="Court booked by"
                        id="session-booker"
                        onChange={(bookedByPlayerId) => {
                        setSessionEditorDraft((current) => current ? {
                          ...current,
                          bookedByPlayerId,
                          playerIds: sessionEditingRecord
                            ? (current.playerIds.includes(bookedByPlayerId) ? current.playerIds : [...current.playerIds, bookedByPlayerId])
                            : [bookedByPlayerId],
                        } : current);
                        }}
                        options={activePlayers.map((player) => ({ value: player.id, label: player.name }))}
                        value={sessionEditorDraft.bookedByPlayerId}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="session-start">Starts</label>
                      <SessionTimePicker id="session-start" label="Starts" onChange={(time) => updateSessionDraft("startTime", time)} value={sessionEditorDraft.startTime} />
                    </div>
                    <div className="field">
                      <label htmlFor="session-end">Ends</label>
                      <SessionTimePicker id="session-end" label="Ends" onChange={(time) => updateSessionDraft("endTime", time)} value={sessionEditorDraft.endTime} />
                    </div>
                    <div className="field">
                      <label htmlFor="court-cost">Court cost (₹)</label>
                      <input id="court-cost" inputMode="decimal" onChange={(event) => updateSessionDraft("courtCost", event.target.value)} placeholder="600" value={sessionEditorDraft.courtCost} />
                    </div>
                    <div className="field">
                      <label htmlFor="default-match-amount">Default match amount (₹)</label>
                      <input id="default-match-amount" inputMode="decimal" onChange={(event) => updateSessionDraft("defaultBet", event.target.value)} placeholder="50" value={sessionEditorDraft.defaultBet} />
                      <span className="field-hint">Per player pairing.</span>
                    </div>
                  </div>
                  {!sessionEditingRecord && <p className="session-create-next-step">Attending players will be selected and confirmed after this booking is created.</p>}
                  {sessionEditorError && <p className="form-error" role="alert">{sessionEditorError}</p>}
                  <div className="modal-actions">
                    <button className="button button-secondary" onClick={closeSessionEditor} type="button">Cancel</button>
                    <button className="button button-primary" type="submit"><Check size={15} />{sessionEditingRecord ? "Save changes" : "Create session"}</button>
                  </div>
                </form>
              </>
            )}
          </section>
        </div>
      )}

      {playerPendingDeletion && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setPlayerPendingDeletion(null);
              setPlayerDeleteBlocker("");
              setPlayerDeleteError("");
            }
          }}
        >
          <section aria-labelledby="delete-player-title" aria-modal="true" className="modal" role="dialog">
            <div className="modal-heading">
              <div>
                <h2 id="delete-player-title">Delete {playerPendingDeletion.name}?</h2>
                <p>Upcoming sessions will remove this player from attendance. Past match and payment history stays, but may show “Removed player”.</p>
              </div>
              <button
                aria-label="Close dialog"
                className="icon-button"
                onClick={() => {
                  setPlayerPendingDeletion(null);
                  setPlayerDeleteBlocker("");
                  setPlayerDeleteError("");
                }}
                type="button"
              >
                <X size={17} />
              </button>
            </div>
            {playerDeleteBlocker && <p className="form-error" role="alert">{playerDeleteBlocker}</p>}
            {playerDeleteError && <p className="form-error" role="alert">{playerDeleteError}</p>}
            <div className="modal-actions">
              <button className="button button-secondary" onClick={() => {
                setPlayerPendingDeletion(null);
                setPlayerDeleteBlocker("");
                setPlayerDeleteError("");
              }} type="button">Cancel</button>
              <button className="button button-secondary delete-player-confirm" disabled={Boolean(playerDeleteBlocker)} onClick={confirmDeletePlayer} type="button">
                <Trash2 size={15} />Delete player
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function Dashboard({
  activePlayerCount,
  onCreateSession,
  onNavigate,
  bettingPayments,
  matches,
  players,
  sessions,
}: {
  activePlayerCount: number;
  onCreateSession: () => void;
  onNavigate: (section: Section) => void;
  bettingPayments: BettingPayment[];
  matches: MatchRecord[];
  players: Player[];
  sessions: BadmintonSession[];
}) {
  const activePlayers = players.filter((player) => player.isActive);
  const leaders = getLeaderboards(activePlayers.map((player) => player.id), matches, sessions, bettingPayments);
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">COURTSIDE LEDGER / 01</p>
          <h1>Dashboard</h1>
          <p>Your group at a glance.</p>
        </div>
        <button className="button button-secondary" onClick={() => onNavigate("players")} type="button">
          <UsersRound size={15} />Manage players
        </button>
      </div>

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">BADMINTON, TOGETHER</p>
          <h1>More court time.<br />Less scorekeeping.</h1>
          <p>Keep your roster close and the numbers clear, so everyone can get back to the next game.</p>
          <button className="button button-primary" onClick={onCreateSession} type="button">
            <CalendarDays size={16} />Create a session
          </button>
        </div>
        <div className="hero-mark" aria-hidden="true"><Shuttlecock /></div>
      </section>

      <section aria-label="Group overview" className="stats-strip">
        <Stat label="Active players" value={activePlayerCount} detail={`${players.length} on roster`} />
        <Stat label="Sessions held" value={sessions.length} detail={sessions.length ? "In your group" : "No sessions yet"} />
        <Stat label="Matches played" value={matches.length} detail={matches.length ? "Completed results" : "No results yet"} />
        <Stat label="Outstanding" value={formatPaise(
          sessions.reduce((total, session) => {
            const shares = splitCourtCost(session.courtCostPaise, session.playerIds);
            return total + session.playerIds
              .filter((playerId) => playerId !== session.bookedByPlayerId)
              .reduce((sessionTotal, playerId) => sessionTotal + Math.max(0, (shares[playerId] ?? 0) - session.courtPayments
                .filter((payment) => payment.fromPlayerId === playerId)
                .reduce((paid, payment) => paid + payment.amountPaise, 0)), 0);
          }, 0) + [...getBettingBalances(matches, bettingPayments).values()]
            .filter((balance) => balance < 0)
            .reduce((sum, balance) => sum + Math.abs(balance), 0),
        )} detail="Court + match payments" />
      </section>

      <div className="dashboard-lower">
        <section>
          <div className="section-title-row">
            <div><h2>Player roster</h2><p>{activePlayerCount} active in the group</p></div>
            <button className="button button-quiet" onClick={() => onNavigate("players")} type="button">
              View all <ArrowRight size={14} />
            </button>
          </div>
          {activePlayers.length === 0 ? (
            <div className="empty-state">
              <UsersRound size={18} />
              <strong>Your roster starts here</strong>
              <p>Start a court booking. You can add the other players after entering the booker’s name.</p>
              <button className="button button-secondary" onClick={onCreateSession} type="button">Create a session</button>
            </div>
          ) : (
            <div className="roster-preview">
              {activePlayers.slice(0, 4).map((player) => (
                <div className="roster-line" key={player.id}>
                  <span className="player-avatar">{initials(player.name)}</span>
                  <span className="roster-name">{player.name}</span>
                  <SkillRating rating={player.skillRating} />
                  <span className="skill-label">{skillNames[player.skillRating]}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <div className="section-title-row">
            <div><h2>Quick actions</h2><p>Keep the group moving</p></div>
          </div>
          <div className="quick-actions">
            <button className="quick-action" onClick={onCreateSession} type="button">
              <span className="quick-icon"><CalendarDays size={17} /></span>
              <span className="quick-title">Create a session<span className="quick-description">Set the court and attendee list</span></span>
              <ArrowRight size={15} color="#89958d" />
            </button>
            <button className="quick-action" onClick={() => onNavigate("matches")} type="button">
              <span className="quick-icon"><Trophy size={17} /></span>
              <span className="quick-title">Match history<span className="quick-description">See results from the group</span></span>
              <ArrowRight size={15} color="#89958d" />
            </button>
            <button className="quick-action" onClick={() => onNavigate("settlement")} type="button">
              <span className="quick-icon"><BadgeIndianRupee size={17} /></span>
              <span className="quick-title">Group balances<span className="quick-description">Court costs and match payments</span></span>
              <ArrowRight size={15} color="#89958d" />
            </button>
          </div>
        </section>
      </div>

      <section className="dashboard-leaderboard">
        <div className="section-title-row"><div><h2>Player leaders</h2><p>Results, not ratings. Skill levels stay manual.</p></div></div>
        {matches.length === 0 ? (
          <div className="leaderboard-empty">Leaderboards appear after the group records its first completed match.</div>
        ) : (
          <div className="leaderboard-grid">
            <div className="leaderboard-item"><span>Most wins</span><strong>{leaders.mostWins ? players.find((player) => player.id === leaders.mostWins?.playerId)?.name : "—"}</strong><small>{leaders.mostWins ? `${leaders.mostWins.wins} wins` : "No wins yet"}</small></div>
            <div className="leaderboard-item"><span>Best win rate</span><strong>{leaders.bestWinPercentage ? players.find((player) => player.id === leaders.bestWinPercentage?.playerId)?.name : "—"}</strong><small>{leaders.bestWinPercentage ? `${leaders.bestWinPercentage.winPercentage.toFixed(0)}% · ${leaders.bestWinPercentage.matchesPlayed} matches` : "Requires 3 matches"}</small></div>
          </div>
        )}
      </section>
    </>
  );
}

function Stat({ label, value, detail }: { label: string; value: string | number; detail: string }) {
  return (
    <div className="stat-item">
      <span className="stat-label">{label}</span>
      <div className="stat-value">{value}</div>
      <span className="stat-detail">{detail}</span>
    </div>
  );
}

function PlayersPage({
  activePlayerCount,
  filteredPlayers,
  matches,
  players,
  bettingPayments,
  sessions,
  onEditPlayer,
  onRequestDeletePlayer,
  onGoToSessions,
  storageError,
  search,
  setSearch,
}: {
  activePlayerCount: number;
  filteredPlayers: Player[];
  matches: MatchRecord[];
  players: Player[];
  bettingPayments: BettingPayment[];
  sessions: BadmintonSession[];
  onEditPlayer: (player: Player) => void;
  onRequestDeletePlayer: (player: Player) => void;
  onGoToSessions: () => void;
  storageError: boolean;
  search: string;
  setSearch: (value: string) => void;
}) {
  const [detailPlayerId, setDetailPlayerId] = useState<string | null>(null);
  const detailPlayer = players.find((player) => player.id === detailPlayerId) ?? null;
  const detailStats = detailPlayer
    ? calculatePlayerStatistics(detailPlayer.id, matches, sessions, bettingPayments)
    : null;
  const detailMatches = detailPlayer
    ? matches.filter((match) => [...match.teamAPlayerIds, ...match.teamBPlayerIds].includes(detailPlayer.id))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 5)
    : [];

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">YOUR BADMINTON GROUP</p>
          <h1>Players</h1>
          <p>{activePlayerCount} active player{activePlayerCount === 1 ? "" : "s"} in the roster.</p>
        </div>
      </div>

      <div className="local-notice" role="status">
        <ShieldAlert size={15} />
        {storageError
          ? <span><strong>Could not save this change.</strong> Check available browser storage and try again.</span>
          : <span><strong>Local development mode.</strong> Roster changes are stored only in this browser. Supabase authentication and shared data access are not connected in this build.</span>}
      </div>

      <div className="player-toolbar">
        <label className="search-wrap">
          <Search size={16} />
          <input aria-label="Search players" onChange={(event) => setSearch(event.target.value)} placeholder="Search players" value={search} />
        </label>
      </div>

      <div className="player-table">
        <div className="player-table-head"><span>Player</span><span>Skill rating</span><span>Status</span><span /></div>
        {filteredPlayers.length === 0 ? (
          <div className="empty-table">
            {search ? <Search size={20} /> : <UserRoundPlusIcon />}
            <strong>{search ? "No players match that search" : "No players added yet"}</strong>
            <p>{search ? "Try a different name." : "Players are added while creating or setting up a session."}</p>
            {!search && <button className="button button-primary" onClick={onGoToSessions} type="button">Open sessions<ArrowRight size={14} /></button>}
          </div>
        ) : filteredPlayers.map((player) => (
          <div className={`player-row${player.isActive ? "" : " inactive-row"}`} key={player.id}>
            <div className="player-cell-name">
              <span className="player-avatar">{initials(player.name)}</span>
              <span className="player-name-copy"><button className="player-open-button" onClick={() => setDetailPlayerId(player.id)} type="button">{player.name}</button><span>Added {new Intl.DateTimeFormat("en", { month: "short", year: "numeric" }).format(new Date(player.createdAt))}</span></span>
            </div>
            <div className="player-rating-cell"><SkillRating rating={player.skillRating} /><span className="skill-label">{skillNames[player.skillRating]}</span></div>
            <div className="player-status-cell"><span className={`status-label${player.isActive ? "" : " inactive"}`}>{player.isActive ? "Active" : "Inactive"}</span></div>
            <div className="player-actions">
              <button aria-label={`Edit ${player.name}`} className="icon-button" onClick={() => onEditPlayer(player)} title="Edit player" type="button"><Pencil size={15} /></button>
              <button aria-label={`Delete ${player.name}`} className="icon-button delete-player-button" onClick={() => onRequestDeletePlayer(player)} title="Delete player" type="button"><Trash2 size={15} /></button>
            </div>
          </div>
        ))}
      </div>

      <div className="skill-guide" aria-label="Skill rating guide">
        {[1, 2, 3, 4, 5].map((rating) => (
          <div className="skill-guide-item" key={rating}><strong>{rating} · {skillNames[rating]}</strong><span>{skillDescriptions[rating]}</span></div>
        ))}
      </div>
      {detailPlayer && detailStats && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetailPlayerId(null); }}>
          <section aria-labelledby="player-detail-title" aria-modal="true" className="modal player-detail-modal" role="dialog">
            <div className="modal-heading">
              <div><p className="eyebrow">PLAYER PROFILE</p><h2 id="player-detail-title">{detailPlayer.name}</h2><p>Manual skill rating {detailPlayer.skillRating} · {skillNames[detailPlayer.skillRating]}</p></div>
              <button aria-label="Close player details" className="icon-button" onClick={() => setDetailPlayerId(null)} type="button"><X size={17} /></button>
            </div>
            <div className="player-detail-stats">
              <div><span>Matches</span><strong>{detailStats.matchesPlayed}</strong></div>
              <div><span>Wins</span><strong>{detailStats.wins}</strong></div>
              <div><span>Losses</span><strong>{detailStats.losses}</strong></div>
              <div><span>Win rate</span><strong>{detailStats.winPercentage.toFixed(0)}%</strong></div>
            </div>
            <div className="player-detail-balances">
              <div><span>Match balance</span><strong className={detailStats.netBettingPaise >= 0 ? "receivable" : "payable"}>{formatPaise(detailStats.netBettingPaise)}</strong><small>{detailStats.netBettingPaise > 0 ? "To receive" : detailStats.netBettingPaise < 0 ? "To pay" : "Settled"}</small></div>
              <div><span>Court balance</span><strong className={detailStats.courtBalancePaise >= 0 ? "receivable" : "payable"}>{formatPaise(Math.abs(detailStats.courtBalancePaise))}</strong><small>{detailStats.courtBalancePaise > 0 ? "To receive" : detailStats.courtBalancePaise < 0 ? "To pay" : "Settled"}</small></div>
            </div>
            <div className="player-detail-history">
              <div className="section-title-row"><div><h2>Recent matches</h2><p>Latest five completed results.</p></div></div>
              {detailMatches.length === 0 ? <p className="player-history-empty">No matches recorded yet.</p> : detailMatches.map((match) => {
                const isWinner = match.winningTeam === "A"
                  ? match.teamAPlayerIds.includes(detailPlayer.id)
                  : match.teamBPlayerIds.includes(detailPlayer.id);
                const teammates = match.winningTeam === "A" ? match.teamAPlayerIds : match.teamBPlayerIds;
                return <div className="player-history-row" key={match.id}><span className={`player-result-mark${isWinner ? " win" : " loss"}`}>{isWinner ? "W" : "L"}</span><span><strong>Match {match.matchNumber}</strong><small>{teammates.filter((id) => id !== detailPlayer.id).map((id) => players.find((player) => player.id === id)?.name ?? "Removed player").join(" + ")}</small></span><time>{new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(new Date(match.createdAt))}</time></div>;
              })}
            </div>
          </section>
        </div>
      )}
    </>
  );
}

function UserRoundPlusIcon() {
  return <UsersRound size={20} />;
}

type SessionDraft = {
  name: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  courtCost: string;
  bookedByPlayerId: string;
  defaultBet: string;
  playerIds: string[];
};

function amountToInput(amountPaise: number) {
  return `${Math.floor(amountPaise / 100)}.${String(amountPaise % 100).padStart(2, "0")}`;
}

function localDateInputValue() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
}

function createSessionDraft(bookedByPlayerId: string): SessionDraft {
  return {
    name: "",
    sessionDate: localDateInputValue(),
    startTime: "19:00",
    endTime: "21:00",
    courtCost: "600",
    bookedByPlayerId,
    defaultBet: "50",
    playerIds: [bookedByPlayerId],
  };
}

function sessionToDraft(session: BadmintonSession): SessionDraft {
  return {
    name: session.name,
    sessionDate: session.sessionDate,
    startTime: session.startTime,
    endTime: session.endTime,
    courtCost: amountToInput(session.courtCostPaise),
    bookedByPlayerId: session.bookedByPlayerId,
    defaultBet: amountToInput(session.defaultBetPaise),
    playerIds: session.playerIds,
  };
}

function SessionsPage({
  activePlayers,
  matches,
  onAddPlayer,
  onDeleteSession,
  onCreateSession,
  onEditSession,
  onEditPlayer,
  onRequestDeletePlayer,
  onEndSession,
  onRecordCourtPayment,
  onResolveMatch,
  onSelectSession,
  onSaveSession,
  onStartMatch,
  onUpdateStatus,
  players,
  selectedSessionId,
  sessions,
}: {
  activePlayers: Player[];
  matches: MatchRecord[];
  onAddPlayer: () => void;
  onDeleteSession: (sessionId: string) => boolean;
  onCreateSession: () => void;
  onEditSession: (session: BadmintonSession) => void;
  onEditPlayer: (player: Player) => void;
  onRequestDeletePlayer: (player: Player) => void;
  onEndSession: (sessionId: string) => boolean;
  onRecordCourtPayment: (sessionId: string, fromPlayerId: string, amountPaise: number) => boolean;
  onResolveMatch: (sessionId: string, match: MatchRecord) => boolean;
  onSelectSession: (sessionId: string | null) => void;
  onSaveSession: (session: BadmintonSession) => boolean;
  onStartMatch: (sessionId: string, match: MatchRecord) => boolean;
  onUpdateStatus: (sessionId: string, status: SessionStatus) => boolean;
  players: Player[];
  selectedSessionId: string | null;
  sessions: BadmintonSession[];
}) {
  const [error, setError] = useState("");
  const [paymentTarget, setPaymentTarget] = useState<{ sessionId: string; playerId: string; duePaise: number } | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentError, setPaymentError] = useState("");

  function changeStatus(session: BadmintonSession, status: SessionStatus) {
    if (status === "cancelled" && !window.confirm("Cancel this session? Its expense records will remain available.")) return;
    if (!onUpdateStatus(session.id, status)) setError("The session status could not be saved.");
  }

  function requestDeleteSession(session: BadmintonSession) {
    const relatedMatchCount = matches.filter((match) => match.sessionId === session.id).length;
    if (!canDeleteSession(session, relatedMatchCount)) {
      setError("Sessions with matches or recorded payments are kept as financial history.");
      return;
    }
    if (!window.confirm(`Permanently delete “${session.name}”? This cannot be undone.`)) return;
    if (!onDeleteSession(session.id)) setError("The session could not be deleted.");
    else setError("");
  }

  function openPayment(sessionId: string, playerId: string, duePaise: number) {
    setPaymentTarget({ sessionId, playerId, duePaise });
    setPaymentAmount(amountToInput(duePaise));
    setPaymentError("");
  }

  function savePayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!paymentTarget) return;
    const amountPaise = parseRupeesToPaise(paymentAmount);
    if (amountPaise === null || amountPaise <= 0 || amountPaise > paymentTarget.duePaise) {
      setPaymentError("Enter an amount greater than ₹0 and no more than the remaining share.");
      return;
    }
    if (!onRecordCourtPayment(paymentTarget.sessionId, paymentTarget.playerId, amountPaise)) {
      setPaymentError("This payment could not be recorded. Refresh the session and try again.");
      return;
    }
    setPaymentTarget(null);
  }

  const orderedSessions = [...sessions].sort((a, b) =>
    `${b.sessionDate}T${b.startTime}`.localeCompare(`${a.sessionDate}T${a.startTime}`));
  const selectedSession = sessions.find((session) => session.id === selectedSessionId);

  if (selectedSession) {
    return <SessionWorkflow
      key={selectedSession.id}
      matches={matches.filter((match) => match.sessionId === selectedSession.id)}
      onAddPlayer={onAddPlayer}
      onBack={() => onSelectSession(null)}
      onEditPlayer={onEditPlayer}
      onRequestDeletePlayer={onRequestDeletePlayer}
      onEndSession={onEndSession}
      onResolveMatch={onResolveMatch}
      onStartMatch={onStartMatch}
      onUpdateSession={onSaveSession}
      players={players}
      session={selectedSession}
    />;
  }

  return (
    <>
      <div className="page-heading">
        <div><p className="eyebrow">COURT BOOKINGS & ATTENDANCE</p><h1>Sessions</h1><p>Set the court, invite the group, split the cost. History with matches or payments is preserved.</p></div>
        <button className="button button-primary" onClick={onCreateSession} type="button"><CirclePlus size={15} />New session</button>
      </div>

      <div className="local-notice" role="status">
        <ShieldAlert size={15} />
        <span><strong>Local development mode.</strong> Sessions and payment entries are stored only in this browser; the Supabase data adapter is not connected yet.</span>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}

      {sessions.length === 0 && (
        <div className="empty-state session-empty">
          <CalendarDays size={20} />
          <strong>{activePlayers.length === 0 ? "Start with a court booking" : "No sessions booked yet"}</strong>
          <p>{activePlayers.length === 0
            ? "Enter the court booker’s name first. If they’re new, they’ll be added to your player list."
            : "Create a session to set the court cost, choose attendees, and calculate each person’s share."}</p>
          <button className="button button-primary" onClick={onCreateSession} type="button"><CirclePlus size={15} />Create first session</button>
        </div>
      )}

      <div className="sessions-list">
        {orderedSessions.map((session) => {
          const shares = splitCourtCost(session.courtCostPaise, session.playerIds);
          const booker = players.find((player) => player.id === session.bookedByPlayerId);
          const amountReceived = session.courtPayments.reduce((sum, payment) => sum + payment.amountPaise, 0);
          const amountToReceive = session.playerIds
            .filter((id) => id !== session.bookedByPlayerId)
            .reduce((sum, id) => sum + (shares[id] ?? 0), 0);
          return (
            <article className="session-card" key={session.id}>
              <div className="session-card-header">
                <div>
                  <div className="session-title-line">
                    <h2>{session.name}</h2>
                    <span className={`session-status status-${session.status}`}>{session.status === "active" ? "In progress" : session.status}</span>
                  </div>
                  <p>{new Intl.DateTimeFormat("en", { weekday: "short", month: "short", day: "numeric", year: "numeric" }).format(new Date(`${session.sessionDate}T00:00:00`))} · {session.startTime}–{session.endTime}</p>
                </div>
                {session.status === "scheduled" && (
                  <button className="button button-secondary" onClick={() => onEditSession(session)} type="button"><Pencil size={14} />Edit</button>
                )}
              </div>

              <div className="session-metrics">
                <div><span>Court cost</span><strong>{formatPaise(session.courtCostPaise)}</strong></div>
                <div><span>Attending</span><strong>{session.playerIds.length} players</strong></div>
                <div><span>Default match amount</span><strong>{formatPaise(session.defaultBetPaise)}</strong></div>
                <div><span>Paid by</span><strong>{booker?.name ?? "Unknown player"}</strong></div>
              </div>

              <div className="court-ledger">
                <div className="court-ledger-heading">
                  <div><h3>Court expense split</h3><span>{formatPaise(amountReceived)} of {formatPaise(amountToReceive)} received by {booker?.name ?? "the booker"}</span></div>
                  <span className="court-share-total">{formatPaise(session.courtCostPaise)} total</span>
                </div>
                <div className="court-rows">
                  {session.playerIds.map((playerId) => {
                    const player = players.find((item) => item.id === playerId);
                    const sharePaise = shares[playerId] ?? 0;
                    const paidPaise = session.courtPayments
                      .filter((payment) => payment.fromPlayerId === playerId)
                      .reduce((sum, payment) => sum + payment.amountPaise, 0);
                    const isBooker = playerId === session.bookedByPlayerId;
                    const duePaise = Math.max(0, sharePaise - paidPaise);
                    const isSettled = isBooker || duePaise === 0;
                    return (
                      <div className="court-row" key={playerId}>
                        <span className="player-avatar">{player ? initials(player.name) : "?"}</span>
                        <span className="court-player-copy"><strong>{player?.name ?? "Removed player"}</strong><span>Share {formatPaise(sharePaise)}{isBooker ? " · paid upfront" : ""}</span></span>
                        <span className={`court-payment-status${isSettled ? " paid" : paidPaise ? " partial" : ""}`}>
                          {isBooker ? "Booker" : duePaise === 0 ? "Paid" : paidPaise > 0 ? `${formatPaise(paidPaise)} paid` : "Unpaid"}
                        </span>
                        {!isBooker && duePaise > 0 && (
                          <button className="text-action" onClick={() => openPayment(session.id, playerId, duePaise)} type="button">Record payment</button>
                        )}
                        {!isBooker && duePaise === 0 && paidPaise > 0 && <span className="court-due">Settled</span>}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="session-card-footer">
                <span>{session.playerIds.length} attending · {session.status === "scheduled" ? "Not started" : session.status === "active" ? "Changes locked" : "Session closed"}</span>
                <div>
                  {session.status === "scheduled" && <button className="text-action" onClick={() => changeStatus(session, "cancelled")} type="button">Cancel session</button>}
                  {canDeleteSession(session, matches.filter((match) => match.sessionId === session.id).length) && <button aria-label={`Delete ${session.name}`} className="icon-button delete-session-button" onClick={() => requestDeleteSession(session)} title="Delete session" type="button"><Trash2 size={15} /></button>}
                  {session.status !== "cancelled" && <button className="button button-primary" onClick={() => onSelectSession(session.id)} type="button">{session.status === "completed" ? "View summary" : session.status === "active" ? "Open live session" : "Continue setup"}<ArrowRight size={14} /></button>}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {paymentTarget && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setPaymentTarget(null); }}>
          <section aria-labelledby="payment-dialog-title" aria-modal="true" className="modal" role="dialog">
            <div className="modal-heading"><div><h2 id="payment-dialog-title">Record court payment</h2><p>Enter the amount actually received. This will be added to the payment history.</p></div><button aria-label="Close dialog" className="icon-button" onClick={() => setPaymentTarget(null)} type="button"><X size={17} /></button></div>
            <form onSubmit={savePayment}>
              <div className="field"><label htmlFor="court-payment-amount">Amount received (₹)</label><input autoFocus id="court-payment-amount" inputMode="decimal" onChange={(event) => setPaymentAmount(event.target.value)} value={paymentAmount} /><span className="field-hint">Remaining share: {formatPaise(paymentTarget.duePaise)}</span></div>
              {paymentError && <p className="form-error" role="alert">{paymentError}</p>}
              <div className="modal-actions"><button className="button button-secondary" onClick={() => setPaymentTarget(null)} type="button">Cancel</button><button className="button button-primary" type="submit"><Check size={15} />Confirm payment</button></div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}

function SettingsPage({ playerCount }: { playerCount: number }) {
  return (
    <>
      <div className="page-heading">
        <div><p className="eyebrow">PREFERENCES & DATA</p><h1>Settings</h1><p>Storage and application status.</p></div>
      </div>
      <div className="notice-panel">
        <h2>Data connection</h2>
        <div className="setting-row">
          <div><strong>Current mode</strong><span>Saved records are limited to this browser and device.</span></div>
          <div className="setting-value">Local development</div>
        </div>
        <div className="setting-row">
          <div><strong>Players stored here</strong><span>Roster data remains in browser storage after refresh.</span></div>
          <div className="setting-value">{playerCount}</div>
        </div>
        <div className="setting-row">
          <div><strong>Shared database</strong><span>The database schema is prepared, but authentication and shared data access are not connected in this build.</span></div>
          <div className="setting-value">Not connected</div>
        </div>
      </div>
    </>
  );
}