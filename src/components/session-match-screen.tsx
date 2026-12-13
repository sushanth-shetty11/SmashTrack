"use client";

import {
  ArrowLeft,
  ArrowRight,
  Check,
  Dices,
  Pause,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import { AnimatePresence, LayoutGroup, animate, motion, useMotionValue, useTransform } from "motion/react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import ConfirmDialog from "@/components/confirm-dialog";
import Confetti from "@/components/confetti";
import { BanterStrip } from "@/components/banter-card";
import GamePointsEditor, { type EditableGameRow } from "@/components/game-points-editor";
import { pickMatchBanter } from "@/lib/memes";
import WaitingPlayerChip from "@/components/waiting-player-chip";
import { clearLiveScoreDraft, useLiveScoreDraft } from "@/hooks/use-live-score-draft";
import type { ToastTone } from "@/hooks/use-toast";
import {
  formatPaise,
  paiseToRupeeInput,
  parseRupeesToPaise,
  type BadmintonSession,
  type MatchFormat,
} from "@/lib/finance";
import {
  buildEqualStakePairs,
  formatPairNames,
  generateRandomTeams,
  getMatchFormat,
  getMatchStakePerPlayerPaise,
  suggestFairTeams,
  summarizeGameScores,
  type MatchGameScore,
  type MatchRecord,
} from "@/lib/matches";
import { getPlayerInitials, type Player } from "@/lib/players";

export type StandingRow = {
  playerId: string;
  name: string;
  matchesPlayed: number;
  wins: number;
  losses: number;
  netPaise: number;
};

/** Compact plain-word standing label ("+₹20", "-₹20", "₹0" and tone). */
export function describeStanding(netPaise: number): {
  label: string;
  shortAmount: string;
  tone: "getting" | "giving" | "even";
} {
  if (netPaise > 0) {
    const formatted = formatPaise(netPaise);
    return { label: `Getting ${formatted}`, shortAmount: `+${formatted}`, tone: "getting" };
  }
  if (netPaise < 0) {
    const formatted = formatPaise(Math.abs(netPaise));
    return { label: `Spending ${formatted}`, shortAmount: `-${formatted}`, tone: "giving" };
  }
  return { label: "Even ₹0", shortAmount: "₹0", tone: "even" };
}

/** At-a-glance proportional visual bars showing who is getting (+) vs spending (-) right now. */
export function VisualBalanceBars({
  rows,
  livePlayerIds,
}: {
  rows: StandingRow[];
  livePlayerIds: Set<string>;
}) {
  const maxAbsPaise = Math.max(100, ...rows.map((row) => Math.abs(row.netPaise)));

  return (
    <div className="visual-bars-list">
      {rows.map((row) => {
        const standing = describeStanding(row.netPaise);
        const barWidthPct = row.netPaise === 0 ? 0 : Math.max(12, Math.round((Math.abs(row.netPaise) / maxAbsPaise) * 100));
        return (
          <div className="visual-bar-row" key={row.playerId}>
            <div className="visual-bar-who">
              <strong>
                {row.name}
                {livePlayerIds.has(row.playerId) && (
                  <span className="inline-live-dot" title="Playing now" />
                )}
              </strong>
              <small>{row.wins}W–{row.losses}L</small>
            </div>
            <div className="visual-bar-track" aria-hidden="true">
              {barWidthPct > 0 && (
                <span
                  className={`visual-bar-fill is-${standing.tone}`}
                  style={{ width: `${barWidthPct}%` }}
                />
              )}
            </div>
            <span className={`visual-bar-amount is-${standing.tone}`}>{standing.shortAmount}</span>
          </div>
        );
      })}
    </div>
  );
}

function parseEditableGames(rows: readonly EditableGameRow[]): {
  ok: true;
  scores: MatchGameScore[];
} | {
  ok: false;
  error: string;
} {
  const scores: MatchGameScore[] = [];
  for (let index = 0; index < rows.length; index += 1) {
    const rawA = rows[index].teamAPoints.trim();
    const rawB = rows[index].teamBPoints.trim();
    if (!rawA && !rawB) continue;
    if (!rawA || !rawB) {
      return { ok: false, error: `Game ${index + 1}: enter both teams' points.` };
    }
    const a = Number(rawA);
    const b = Number(rawB);
    if (a === b) {
      return { ok: false, error: `Game ${index + 1}: a game can't end tied.` };
    }
    if (!Number.isInteger(a) || a < 0 || a > 99 || !Number.isInteger(b) || b < 0 || b > 99) {
      return { ok: false, error: `Game ${index + 1}: enter valid integer points (0–99).` };
    }
    scores.push({ gameNumber: scores.length + 1, teamAPoints: a, teamBPoints: b });
  }
  return { ok: true, scores };
}

function toEditableGameRows(scores: readonly MatchGameScore[] | undefined): EditableGameRow[] {
  if (!scores || scores.length === 0) {
    return [{ teamAPoints: "", teamBPoints: "" }];
  }
  return scores.map((item) => ({
    teamAPoints: String(item.teamAPoints),
    teamBPoints: String(item.teamBPoints),
  }));
}

type MatchOutcomeSnapshot =
  | {
    kind: "completed";
    matchId: string;
    matchNumber: number;
    format: MatchFormat;
    winningTeam: "A" | "B";
    winnerNames: string;
    loserNames: string;
    stakePaise: number;
    gameScores: MatchGameScore[];
  }
  | {
    kind: "removed";
    matchNumber: number;
    format: MatchFormat;
    teamANames: string;
    teamBNames: string;
  };

/** Compact mobile-first Match Screen: Setup, Winner + Optional Game Points, Visual Balance Bars & Match History. */
/** Whole-rupee amount with an explicit sign, e.g. +₹40, −₹20, ₹0. */
function signedPaise(paise: number): string {
  if (paise > 0) return `+${formatPaise(paise)}`;
  if (paise < 0) return `−${formatPaise(Math.abs(paise))}`;
  return formatPaise(0);
}

/** A number that counts from its old value to its new one, so a changed payout is seen, not just read. */
function CountUp({ paise, from = paise }: { paise: number; from?: number }) {
  const value = useMotionValue(from);
  const text = useTransform(value, (v) => signedPaise(Math.round(v / 100) * 100));
  useEffect(() => {
    const controls = animate(value, paise, { delay: 0.25, duration: 0.8, ease: [0.22, 1, 0.36, 1] });
    return () => controls.stop();
  }, [paise, value]);
  return <motion.span>{text}</motion.span>;
}

export default function SessionMatchScreen({
  onViewPlayer,
  canManage,
  session,
  sessionMatches,
  activeAttendees,
  standingsRows,
  playerMap,
  matchCounts,
  mode,
  focusedMatch,
  onBackToSession,
  onMatchCreated,
  onSelectNewMatch,
  onUpdateSession,
  onStartMatch,
  onResolveMatch,
  onUpdateMatch,
  onDeleteMatch,
  onNotify,
}: {
  /** Opens a player's stats for this session (long-press menu). */
  onViewPlayer?: (playerId: string) => void;
  canManage: boolean;
  session: BadmintonSession;
  sessionMatches: MatchRecord[];
  activeAttendees: Player[];
  standingsRows: StandingRow[];
  playerMap: Map<string, Player>;
  matchCounts: Map<string, number>;
  mode: "new" | "match";
  focusedMatch: MatchRecord | null;
  onBackToSession: () => void;
  onMatchCreated: (matchId: string) => void;
  onSelectNewMatch: () => void;
  onUpdateSession: (patch: Partial<BadmintonSession>) => Promise<boolean>;
  onStartMatch: (sessionId: string, match: MatchRecord) => { ok: true } | { ok: false; error: string } | Promise<{ ok: true } | { ok: false; error: string }>;
  onResolveMatch: (sessionId: string, match: MatchRecord) => boolean | Promise<boolean>;
  onUpdateMatch: (match: MatchRecord) => boolean | Promise<boolean>;
  onDeleteMatch: (matchId: string) => boolean | Promise<boolean>;
  onNotify: (message: string, tone?: ToastTone) => void;
}) {
  function playerName(id: string) {
    return playerMap.get(id)?.name ?? "Removed player";
  }

  const liveMatches = useMemo(
    () => sessionMatches.filter((match) => match.status === "in_progress"),
    [sessionMatches],
  );
  const livePlayerIds = useMemo(
    () => new Set(liveMatches.flatMap((match) => [...match.teamAPlayerIds, ...match.teamBPlayerIds])),
    [liveMatches],
  );
  const netByPlayerId = useMemo(
    () => new Map(standingsRows.map((row) => [row.playerId, row.netPaise])),
    [standingsRows],
  );

  const previousMatch = [...sessionMatches].reverse().find((match) => match.status !== "in_progress") ?? null;
  const nextMatchNumber = sessionMatches.reduce((max, match) => Math.max(max, match.matchNumber), 0) + 1;
  const rememberedFormat: MatchFormat = session.lastMatchFormat
    ?? (previousMatch ? getMatchFormat(previousMatch) : "2v2");

  // Deterministic initial suggestion avoids any SSR/client hydration mismatch.
  const initialSuggestion = useMemo(
    () => suggestFairTeams(activeAttendees, sessionMatches, {
      format: rememberedFormat,
      excludedPlayerIds: [...livePlayerIds],
      random: () => 0.5,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [matchFormat, setMatchFormat] = useState<MatchFormat>(rememberedFormat);
  const [draftTeamA, setDraftTeamA] = useState<string[]>(() => {
    const seeded = session.draftTeamAPlayerIds.filter((id) => session.playerIds.includes(id) && !livePlayerIds.has(id));
    if (seeded.length > 0) return seeded.slice(0, rememberedFormat === "1v1" ? 1 : 2);
    return initialSuggestion?.teamA ?? [];
  });
  const [draftTeamB, setDraftTeamB] = useState<string[]>(() => {
    const seeded = session.draftTeamBPlayerIds.filter((id) => session.playerIds.includes(id) && !livePlayerIds.has(id));
    if (seeded.length > 0) return seeded.slice(0, rememberedFormat === "1v1" ? 1 : 2);
    return initialSuggestion?.teamB ?? [];
  });
  const [activeSide, setActiveSide] = useState<"A" | "B">("A");
  const [dismissedBanterId, setDismissedBanterId] = useState<string | null>(null);
  // The meme pick reads per-device history, so it renders only on the client to match what the server sent.
  const isHydrated = useSyncExternalStore(() => () => {}, () => true, () => false);
  const [sittingOutIds, setSittingOutIds] = useState<string[]>([]);
  const [skippedMatchupKeys, setSkippedMatchupKeys] = useState<string[]>([]);
  const [suggestionReasons, setSuggestionReasons] = useState<string[]>([]);
  const [betAmount, setBetAmount] = useState(() => {
    const latestMatch = [...sessionMatches]
      .filter((m) => m.status !== "abandoned")
      .sort((a, b) => b.matchNumber - a.matchNumber)[0];
    return paiseToRupeeInput(latestMatch ? getMatchStakePerPlayerPaise(latestMatch) : session.defaultBetPaise);
  });
  const [shuffleTick, setShuffleTick] = useState(0);
  const [preStartOpen, setPreStartOpen] = useState(false);
  const [isStartingMatch, setIsStartingMatch] = useState(false);
  const startingMatchRef = useRef(false);
  const preStartDialogRef = useRef<HTMLDialogElement>(null);
  const preStartPressedOutsideRef = useRef(false);

  const [selectedWinner, setSelectedWinner] = useState<"A" | "B" | null>(null);
  const [confettiBurst, setConfettiBurst] = useState(0);
  const {
    rows: liveGameRows,
    setRows: setLiveGameRows,
    reset: resetLiveScore,
  } = useLiveScoreDraft(focusedMatch?.status === "in_progress" ? focusedMatch.id : null);
  const [showManualPoints, setShowManualPoints] = useState(false);
  const [showPostPointsEditor, setShowPostPointsEditor] = useState(false);
  const [postGameRows, setPostGameRows] = useState<EditableGameRow[]>([{ teamAPoints: "", teamBPoints: "" }]);
  const [isCompletingMatch, setIsCompletingMatch] = useState(false);
  const [isSavingPostPoints, setIsSavingPostPoints] = useState(false);

  const [outcomeSnapshot, setOutcomeSnapshot] = useState<MatchOutcomeSnapshot | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<
    | { kind: "remove_live"; match: MatchRecord }
    | { kind: "delete_completed"; match: MatchRecord }
    | { kind: "switch_winner"; match: MatchRecord; winningTeam: "A" | "B" }
    | null
  >(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const dialog = preStartDialogRef.current;
    if (!dialog) return;
    if (preStartOpen && !dialog.open) {
      dialog.showModal();
    } else if (!preStartOpen && dialog.open) {
      dialog.close();
    }
  }, [preStartOpen]);

  const teamLimit = matchFormat === "1v1" ? 1 : 2;
  const validDraftA = draftTeamA
    .filter((id) => session.playerIds.includes(id) && !livePlayerIds.has(id) && !sittingOutIds.includes(id))
    .slice(0, teamLimit);
  const validDraftB = draftTeamB
    .filter((id) => session.playerIds.includes(id) && !livePlayerIds.has(id) && !sittingOutIds.includes(id) && !validDraftA.includes(id))
    .slice(0, teamLimit);

  const selectedSet = new Set([...validDraftA, ...validDraftB]);
  const waitingPlayers = activeAttendees.filter((player) => !selectedSet.has(player.id));
  const stakePreviewPaise = parseRupeesToPaise(betAmount) ?? session.defaultBetPaise;
  const presetValues = [...new Set(["10", "20", "50", paiseToRupeeInput(session.defaultBetPaise).replace(/\.00$/, "")])];

  // Auto-hint winner when user enters optional game scores
  const liveScoreSummary = useMemo(() => {
    const parsed = parseEditableGames(liveGameRows);
    return parsed.ok ? summarizeGameScores(parsed.scores) : null;
  }, [liveGameRows]);

  function applyFairSuggestion(
    targetFormat: MatchFormat = matchFormat,
    customExcluded: readonly string[] = [...livePlayerIds, ...sittingOutIds],
    customAvoidKeys: readonly string[] = skippedMatchupKeys,
  ) {
    const suggestion = suggestFairTeams(activeAttendees, sessionMatches, {
      format: targetFormat,
      excludedPlayerIds: customExcluded,
      avoidMatchupKeys: customAvoidKeys,
    });
    if (!suggestion) {
      if (customAvoidKeys.length > 0) {
        const resetSuggestion = suggestFairTeams(activeAttendees, sessionMatches, {
          format: targetFormat,
          excludedPlayerIds: customExcluded,
        });
        if (resetSuggestion) {
          setDraftTeamA(resetSuggestion.teamA);
          setDraftTeamB(resetSuggestion.teamB);
          setSkippedMatchupKeys([resetSuggestion.matchupKey]);
          setSuggestionReasons(resetSuggestion.reasons);
          setShuffleTick((t) => t + 1);
          setError("");
          return;
        }
      }
      setError(`Need at least ${targetFormat === "1v1" ? 2 : 4} available players.`);
      return;
    }
    setDraftTeamA(suggestion.teamA);
    setDraftTeamB(suggestion.teamB);
    setSkippedMatchupKeys((prev) => [...prev.slice(-11), suggestion.matchupKey]);
    setSuggestionReasons(suggestion.reasons);
    setError("");
  }

  function handleSwitchFormat(nextFormat: MatchFormat) {
    if (!canManage || nextFormat === matchFormat) return;
    setMatchFormat(nextFormat);
    setError("");
    void onUpdateSession({ lastMatchFormat: nextFormat });
    applyFairSuggestion(nextFormat, [...livePlayerIds, ...sittingOutIds], []);
  }

  function handleShuffle() {
    if (!canManage) return;
    const generated = generateRandomTeams(activeAttendees, {
      format: matchFormat,
      excludedPlayerIds: [...livePlayerIds, ...sittingOutIds],
    });
    if (!generated) {
      setError(`Need at least ${teamLimit * 2} available players for ${matchFormat}.`);
      return;
    }
    setDraftTeamA(generated.teamA);
    setDraftTeamB(generated.teamB);
    setSuggestionReasons(["Shuffled randomly."]);
    setError("");
  }

  function handleAddToCourt(playerId: string, forcedSide?: "A" | "B") {
    if (!canManage) return;
    if (livePlayerIds.has(playerId) || sittingOutIds.includes(playerId)) return;
    if (validDraftA.includes(playerId) || validDraftB.includes(playerId)) return;

    const addToSide = (side: "A" | "B") => {
      if (side === "A") {
        const nextA = [...validDraftA, playerId];
        setDraftTeamA(nextA);
        if (nextA.length >= teamLimit && validDraftB.length < teamLimit) {
          setActiveSide("B");
        }
      } else {
        const nextB = [...validDraftB, playerId];
        setDraftTeamB(nextB);
        if (nextB.length >= teamLimit && validDraftA.length < teamLimit) {
          setActiveSide("A");
        }
      }
    };

    if (forcedSide) {
      const room = (forcedSide === "A" ? validDraftA : validDraftB).length < teamLimit;
      if (!room) {
        setError(`Team ${forcedSide} is full. Remove a player first.`);
        return;
      }
      addToSide(forcedSide);
    } else if (activeSide === "A" && validDraftA.length < teamLimit) {
      addToSide("A");
    } else if (activeSide === "B" && validDraftB.length < teamLimit) {
      addToSide("B");
    } else if (validDraftA.length < teamLimit) {
      addToSide("A");
    } else if (validDraftB.length < teamLimit) {
      addToSide("B");
    } else if (activeSide === "A") {
      setDraftTeamA([...validDraftA.slice(0, teamLimit - 1), playerId]);
    } else {
      setDraftTeamB([...validDraftB.slice(0, teamLimit - 1), playerId]);
    }
    setSuggestionReasons([]);
    setError("");
  }

  function handleRemoveFromCourt(side: "A" | "B", playerId: string) {
    if (!canManage) return;
    if (side === "A") {
      setDraftTeamA(validDraftA.filter((id) => id !== playerId));
      setActiveSide("A");
    } else {
      setDraftTeamB(validDraftB.filter((id) => id !== playerId));
      setActiveSide("B");
    }
    setSuggestionReasons([]);
  }

  function toggleSitOut(playerId: string) {
    if (!canManage || livePlayerIds.has(playerId)) return;
    const isOut = sittingOutIds.includes(playerId);
    const nextOut = isOut ? sittingOutIds.filter((id) => id !== playerId) : [...sittingOutIds, playerId];
    setSittingOutIds(nextOut);
    if (!isOut) {
      setDraftTeamA(validDraftA.filter((id) => id !== playerId));
      setDraftTeamB(validDraftB.filter((id) => id !== playerId));
    }
  }

  function handleRequestStartPopup() {
    if (!canManage) return;
    if (liveMatches.length >= 2) {
      setError("2 matches are already live. Finish a live match first.");
      return;
    }
    if (validDraftA.length !== teamLimit || validDraftB.length !== teamLimit) {
      setError(`Pick ${teamLimit} player${teamLimit > 1 ? "s" : ""} per side.`);
      return;
    }
    const parsedAmount = parseRupeesToPaise(betAmount);
    if (parsedAmount === null || parsedAmount < 0) {
      setError("Enter a valid per-player bet amount.");
      return;
    }
    setError("");
    setPreStartOpen(true);
  }

  async function confirmAndStartMatch() {
    if (!canManage) return;
    const amountPaise = parseRupeesToPaise(betAmount);
    if (amountPaise === null || amountPaise < 0) {
      setError("Enter a valid per-player bet amount.");
      setPreStartOpen(false);
      return;
    }
    await startMatchWith(validDraftA, validDraftB, amountPaise);
  }

  /** Create and start a match from these teams. */
  async function startMatchWith(teamA: string[], teamB: string[], amountPaise: number) {
    if (!canManage || startingMatchRef.current) return;
    startingMatchRef.current = true;
    setIsStartingMatch(true);
    try {
      const now = new Date().toISOString();
      const match: MatchRecord = {
        id: crypto.randomUUID(),
        sessionId: session.id,
        matchNumber: nextMatchNumber,
        teamAPlayerIds: teamA,
        teamBPlayerIds: teamB,
        bettingPairs: buildEqualStakePairs(teamA, teamB, amountPaise),
        winningTeam: null,
        status: "in_progress",
        gameScores: [],
        createdAt: now,
        updatedAt: now,
      };
      const outcome = await onStartMatch(session.id, match);
      if (!outcome.ok) {
        setPreStartOpen(false);
        setError(outcome.error);
        return;
      }
      setError("");
      setPreStartOpen(false);
      setSelectedWinner(null);
      resetLiveScore();
      setOutcomeSnapshot(null);
      onMatchCreated(match.id);
      onNotify(`Match #${match.matchNumber} started.`);
    } finally {
      startingMatchRef.current = false;
      setIsStartingMatch(false);
    }
  }

  function updateGameScoreRow(
    setter: React.Dispatch<React.SetStateAction<EditableGameRow[]>>,
    index: number,
    field: keyof EditableGameRow,
    value: string,
  ) {
    const clean = value.replace(/[^0-9]/g, "").slice(0, 2);
    setter((prev) => prev.map((row, idx) => (idx === index ? { ...row, [field]: clean } : row)));
  }

  async function handleCompleteMatch() {
    if (!canManage || !focusedMatch || focusedMatch.status !== "in_progress") return;
    const parsedScores = parseEditableGames(liveGameRows);
    if (!parsedScores.ok) {
      setError(parsedScores.error);
      return;
    }
    const inferredWinner = selectedWinner ?? summarizeGameScores(parsedScores.scores)?.winnerHint ?? null;
    if (!inferredWinner) {
      setError("Tap the winning team to complete.");
      return;
    }

    setIsCompletingMatch(true);
    try {
      const teamANames = formatPairNames(focusedMatch.teamAPlayerIds, playerName);
      const teamBNames = formatPairNames(focusedMatch.teamBPlayerIds, playerName);
      const stakePaise = getMatchStakePerPlayerPaise(focusedMatch);
      const format = getMatchFormat(focusedMatch);
      const result: MatchRecord = {
        ...focusedMatch,
        winningTeam: inferredWinner,
        status: "completed",
        gameScores: parsedScores.scores,
        updatedAt: new Date().toISOString(),
      };
      const saved = await onResolveMatch(session.id, result);
      if (!saved) {
        setError("Could not save match result. Try again.");
        return;
      }
      setError("");
      clearLiveScoreDraft(focusedMatch.id);
      const winnerNames = inferredWinner === "A" ? teamANames : teamBNames;
      const loserNames = inferredWinner === "A" ? teamBNames : teamANames;
      setShowPostPointsEditor(false);
      setPostGameRows(toEditableGameRows(parsedScores.scores));
      setOutcomeSnapshot({
        kind: "completed",
        matchId: focusedMatch.id,
        matchNumber: focusedMatch.matchNumber,
        format,
        winningTeam: inferredWinner,
        winnerNames,
        loserNames,
        stakePaise,
        gameScores: parsedScores.scores,
      });
      setConfettiBurst((count) => count + 1);
      onNotify(`Match #${focusedMatch.matchNumber}: ${winnerNames} won!`);
    } finally {
      setIsCompletingMatch(false);
    }
  }

  async function handleSavePostPoints(targetMatch: MatchRecord) {
    if (!canManage) return;
    const parsed = parseEditableGames(postGameRows);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setIsSavingPostPoints(true);
    try {
      const ok = await onUpdateMatch({
        ...targetMatch,
        gameScores: parsed.scores,
        updatedAt: new Date().toISOString(),
      });
      if (!ok) {
        setError("Could not save game points.");
        return;
      }
      setError("");
      setShowPostPointsEditor(false);
      if (outcomeSnapshot?.kind === "completed" && outcomeSnapshot.matchId === targetMatch.id) {
        setOutcomeSnapshot({ ...outcomeSnapshot, gameScores: parsed.scores });
      }
      onNotify(parsed.scores.length > 0 ? "Game points saved." : "Game points cleared.");
    } finally {
      setIsSavingPostPoints(false);
    }
  }

  async function handleConfirmAction() {
    if (!confirmDialog) return;
    const action = confirmDialog;
    setConfirmDialog(null);

    if (action.kind === "remove_live") {
      const cancelled = await onResolveMatch(session.id, {
        ...action.match,
        winningTeam: null,
        status: "abandoned",
        gameScores: [],
        updatedAt: new Date().toISOString(),
      });
      if (!cancelled) {
        setError("Could not cancel this match.");
        return;
      }
      clearLiveScoreDraft(action.match.id);
      setOutcomeSnapshot({
        kind: "removed",
        matchNumber: action.match.matchNumber,
        format: getMatchFormat(action.match),
        teamANames: formatPairNames(action.match.teamAPlayerIds, playerName),
        teamBNames: formatPairNames(action.match.teamBPlayerIds, playerName),
      });
      onNotify(`Match #${action.match.matchNumber} removed.`, "info");
      return;
    }

    if (action.kind === "delete_completed") {
      const deleted = await onDeleteMatch(action.match.id);
      if (!deleted) {
        setError("Could not delete this match.");
        return;
      }
      setOutcomeSnapshot({
        kind: "removed",
        matchNumber: action.match.matchNumber,
        format: getMatchFormat(action.match),
        teamANames: formatPairNames(action.match.teamAPlayerIds, playerName),
        teamBNames: formatPairNames(action.match.teamBPlayerIds, playerName),
      });
      onNotify(`Removed Match #${action.match.matchNumber}.`, "info");
      return;
    }

    const saved = await onUpdateMatch({
      ...action.match,
      winningTeam: action.winningTeam,
      status: "completed",
      updatedAt: new Date().toISOString(),
    });
    if (!saved) {
      setError("Could not update match winner.");
      return;
    }
    const teamANames = formatPairNames(action.match.teamAPlayerIds, playerName);
    const teamBNames = formatPairNames(action.match.teamBPlayerIds, playerName);
    onNotify(`Updated Match #${action.match.matchNumber} winner.`);
    setOutcomeSnapshot({
      kind: "completed",
      matchId: action.match.id,
      matchNumber: action.match.matchNumber,
      format: getMatchFormat(action.match),
      winningTeam: action.winningTeam,
      winnerNames: action.winningTeam === "A" ? teamANames : teamBNames,
      loserNames: action.winningTeam === "A" ? teamBNames : teamANames,
      stakePaise: getMatchStakePerPlayerPaise(action.match),
      gameScores: action.match.gameScores ?? [],
    });
  }

  const isNotFound = mode === "match" && !focusedMatch && outcomeSnapshot === null;
  const showOutcomeOnly = outcomeSnapshot !== null;
  const isLiveView = !showOutcomeOnly && mode === "match" && focusedMatch?.status === "in_progress";
  const isPastMatchView = !showOutcomeOnly && mode === "match" && focusedMatch && focusedMatch.status !== "in_progress";
  const isSetupView = !showOutcomeOnly && mode === "new";

  const pointsWinnerHint = liveScoreSummary?.winnerHint ?? null;
  const effectiveWinner = pointsWinnerHint ?? selectedWinner;

  const lastNonAbandonedMatch = useMemo(
    () => [...sessionMatches].filter((m) => m.status !== "abandoned").sort((a, b) => b.matchNumber - a.matchNumber)[0] ?? null,
    [sessionMatches],
  );
  const lastMatchPlayerIds = useMemo(
    () => new Set(lastNonAbandonedMatch ? [...lastNonAbandonedMatch.teamAPlayerIds, ...lastNonAbandonedMatch.teamBPlayerIds] : []),
    [lastNonAbandonedMatch],
  );

  return (
    <div className="match-screen-shell">
      <Confetti burst={confettiBurst} />
      <div className="match-screen-topbar">
        <button className="flat-back-btn" onClick={onBackToSession} type="button">
          <ArrowLeft size={16} /><span>Back</span>
        </button>
        <span className={`session-status ${isLiveView ? "status-active" : isSetupView ? "status-scheduled" : isNotFound ? "status-cancelled" : "status-completed"}`}>
          {isLiveView
            ? `Live · #${focusedMatch.matchNumber}`
            : isSetupView
              ? `Match #${nextMatchNumber}`
              : isNotFound
                ? "Not found"
                : outcomeSnapshot
                  ? `Match #${outcomeSnapshot.matchNumber}`
                  : focusedMatch
                    ? `Match #${focusedMatch.matchNumber}`
                    : "Match"}
        </span>
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}

      {isNotFound && (
        <section className="workflow-panel compact-panel outcome-standings-panel">
          <div className="outcome-hero compact is-removed">
            <div className="outcome-hero-copy">
              <h2>Match not found</h2>
              <p>This match is no longer in {session.name}.</p>
            </div>
          </div>
          <button className="button button-primary compact-cta full-width-cta" onClick={onBackToSession} type="button">
            <ArrowLeft size={14} />Back
          </button>
        </section>
      )}

      {/* PHASE 1: COMPACT SETUP & SHUFFLE */}
      {isSetupView && canManage && (
        <section className="workflow-panel compact-panel match-builder-panel">
          <div className="compact-panel-head">
            <h2>New Match #{nextMatchNumber}</h2>
            <div className="format-segmented compact" role="group" aria-label="Match format">
              <button
                aria-pressed={matchFormat === "1v1"}
                className={`format-pill${matchFormat === "1v1" ? " active" : ""}`}
                onClick={() => handleSwitchFormat("1v1")}
                type="button"
              >
                1v1
              </button>
              <button
                aria-pressed={matchFormat === "2v2"}
                className={`format-pill${matchFormat === "2v2" ? " active" : ""}`}
                onClick={() => handleSwitchFormat("2v2")}
                type="button"
              >
                2v2
              </button>
            </div>
          </div>

          <div className="compact-toolbar-row">
            <button className="compact-tool-btn" onClick={() => applyFairSuggestion()} type="button">
              <Sparkles size={13} />Suggest fair
            </button>
            <button className="compact-tool-btn" onClick={handleShuffle} type="button">
              <Dices size={13} />Shuffle
            </button>
            {(validDraftA.length > 0 || validDraftB.length > 0) && (
              <button
                className="compact-tool-btn is-quiet"
                onClick={() => {
                  setDraftTeamA([]);
                  setDraftTeamB([]);
                  setActiveSide("A");
                  setSuggestionReasons([]);
                }}
                type="button"
              >
                Clear
              </button>
            )}
          </div>

          {suggestionReasons.length > 0 && (
            <p className="suggestion-reason-note compact">{suggestionReasons.join(" ")}</p>
          )}

          {activeAttendees.length < 2 && (
            <div className="local-notice compact" role="status">
              <span>Add at least 2 players in the session first.</span>
            </div>
          )}

          {activeAttendees.length >= 2 && activeAttendees.length < 4 && matchFormat === "2v2" && (
            <div className="local-notice compact" role="status">
              <span>{activeAttendees.length} players in session — switch to <strong>1v1</strong> or add more.</span>
            </div>
          )}

          <div className="court-slots-board compact">
            {(["A", "B"] as const).map((side) => {
              const ids = side === "A" ? validDraftA : validDraftB;
              const isTarget = activeSide === side;
              const teamTitle = ids.length > 0 ? formatPairNames(ids, playerName) : `Team ${side}`;
              return (
                <div
                  className={`court-side-box compact team-${side.toLowerCase()}${isTarget ? " is-receiving" : ""}`}
                  key={side}
                >
                  <button
                    className="court-side-header"
                    onClick={() => setActiveSide(side)}
                    type="button"
                  >
                    <strong>{teamTitle}</strong>
                    <span className="slot-target-badge">
                      {isTarget ? "Active" : `Team ${side}`}
                    </span>
                  </button>
                  <div className="court-slot-list compact">
                    {Array.from({ length: teamLimit }).map((_, slotIdx) => {
                      const playerId = ids[slotIdx];
                      if (playerId) {
                        return (
                          <motion.button
                            animate={{ opacity: 1, scale: 1 }}
                            className="flat-slot-row"
                            initial={{ opacity: 0.7, scale: 0.94 }}
                            key={`${playerId}-${shuffleTick}`}
                            layout
                            onClick={() => handleRemoveFromCourt(side, playerId)}
                            title={`Remove ${playerName(playerId)}`}
                            transition={{ damping: 26, stiffness: 380, type: "spring" }}
                            type="button"
                            whileTap={{ scale: 0.96 }}
                          >
                            <span className="mini-initials">{getPlayerInitials(playerName(playerId))}</span>
                            <span className="slotted-player-name">{playerName(playerId)}</span>
                            <small>{matchCounts.get(playerId) ?? 0}M</small>
                            <X aria-hidden="true" size={13} />
                          </motion.button>
                        );
                      }
                      return (
                        <button
                          className="empty-slot-target compact"
                          key={`empty-${side}-${slotIdx}`}
                          onClick={() => setActiveSide(side)}
                          type="button"
                        >
                          <Plus size={13} />
                          <span>Tap player</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {(() => {
            const activePoolPlayers = [...waitingPlayers]
              .filter((player) => !sittingOutIds.includes(player.id) || livePlayerIds.has(player.id))
              .sort((a, b) => (matchCounts.get(a.id) ?? 0) - (matchCounts.get(b.id) ?? 0) || a.name.localeCompare(b.name));
            const sittingOutPlayers = [...waitingPlayers]
              .filter((player) => sittingOutIds.includes(player.id) && !livePlayerIds.has(player.id))
              .sort((a, b) => a.name.localeCompare(b.name));

            const tileMotion = {
              animate: { opacity: 1, scale: 1 },
              exit: { opacity: 0, scale: 0.94, transition: { duration: 0.12 } },
              initial: { opacity: 0, scale: 0.94 },
              layout: true,
              transition: { damping: 30, stiffness: 420, type: "spring" as const },
            };

            return (
              <LayoutGroup id="player-pool">
                <div className="waiting-pool-section compact">
                  <div className="waiting-pool-head">
                    <strong>Tap to add to Team {activeSide}</strong>
                    <span>{activePoolPlayers.length} available</span>
                  </div>
                  {activePoolPlayers.length === 0 ? (
                    <p className="field-hint">
                      {sittingOutPlayers.length > 0 ? "Everyone else is sitting out below." : "All checked-in players are assigned."}
                    </p>
                  ) : (
                    <div className="pool-grid">
                      <AnimatePresence initial={false}>
                        {activePoolPlayers.map((player) => {
                          const onLiveCourt = livePlayerIds.has(player.id);
                          const played = matchCounts.get(player.id) ?? 0;
                          const restedLast = Boolean(lastNonAbandonedMatch && !lastMatchPlayerIds.has(player.id) && !onLiveCourt);
                          return (
                            <motion.div
                              {...tileMotion}
                              className={`pool-tile${onLiveCourt ? " is-busy" : ""}`}
                              key={player.id}
                              layoutId={`pool-${player.id}`}
                            >
                              <>
                              <WaitingPlayerChip
                                canManage={canManage}
                                name={player.name}
                                onAdd={() => handleAddToCourt(player.id)}
                                onAddToSide={(side) => handleAddToCourt(player.id, side)}
                                onLiveCourt={onLiveCourt}
                                onSitOut={() => toggleSitOut(player.id)}
                                onViewStats={onViewPlayer ? () => onViewPlayer(player.id) : undefined}
                                played={played}
                                restedLast={restedLast}
                                teamLabelA="Team A"
                                teamLabelB="Team B"
                              />
                              {!onLiveCourt && (
                                <button
                                  aria-label={`Mark ${player.name} as sitting out`}
                                  className="pool-toggle"
                                  onClick={() => toggleSitOut(player.id)}
                                  title="Sit out"
                                  type="button"
                                >
                                  <Pause aria-hidden="true" size={15} />
                                </button>
                              )}
                              </>
                            </motion.div>
                          );
                        })}
                      </AnimatePresence>
                    </div>
                  )}
                </div>

                {sittingOutPlayers.length > 0 && (
                  <div className="waiting-pool-section compact">
                    <div className="waiting-pool-head">
                      <strong>Sitting out</strong>
                      <span>{sittingOutPlayers.length} paused</span>
                    </div>
                    <div className="pool-grid">
                      <AnimatePresence initial={false}>
                        {sittingOutPlayers.map((player) => (
                          <motion.div
                            {...tileMotion}
                            className="pool-tile is-paused"
                            key={player.id}
                            layoutId={`pool-${player.id}`}
                          >
                            <>
                            <span className="pool-paused-name">
                              <span>{player.name}</span>
                              <small>Paused</small>
                            </span>
                            <button
                              aria-label={`Rejoin ${player.name} to available pool`}
                              className="pool-toggle is-rejoin"
                              onClick={() => toggleSitOut(player.id)}
                              type="button"
                            >
                              Rejoin
                            </button>
                            </>
                          </motion.div>
                        ))}
                      </AnimatePresence>
                    </div>
                  </div>
                )}
              </LayoutGroup>
            );
          })()}

          <div className="stake-setup-box compact">
            <div className="stake-setup-head">
              <label htmlFor="workflow-bet-amount">Stake / player</label>
              <span className="stake-pot-badge">
                {formatPaise(stakePreviewPaise)} each
              </span>
            </div>
            <div className="stake-presets-row">
              {presetValues.map((preset) => (
                <button
                  className={`stake-preset-chip compact${betAmount.replace(/\.00$/, "") === preset ? " active" : ""}`}
                  key={preset}
                  onClick={() => setBetAmount(preset)}
                  type="button"
                >
                  ₹{preset}
                </button>
              ))}
              <input
                className="stake-custom-input compact"
                id="workflow-bet-amount"
                inputMode="decimal"
                onChange={(event) => setBetAmount(event.target.value)}
                placeholder="20"
                value={betAmount}
              />
            </div>
          </div>

          <button
            className="button button-primary compact-cta full-width-cta"
            disabled={isStartingMatch || validDraftA.length !== teamLimit || validDraftB.length !== teamLimit}
            onClick={handleRequestStartPopup}
            type="button"
          >
            <Trophy size={15} />
            Start Match #{nextMatchNumber}
          </button>
        </section>
      )}

      {/* PHASE 2: LIVE MATCH — SELECT WINNER & OPTIONAL GAME POINTS */}
      {isLiveView && focusedMatch && (
        <section className="workflow-panel compact-panel live-decide-panel">
          <div className="compact-panel-head">
            <div>
              <h2>Who won?</h2>
              <p className="compact-sub">
                Match #{focusedMatch.matchNumber} · {getMatchFormat(focusedMatch)} · {formatPaise(getMatchStakePerPlayerPaise(focusedMatch))}/player
              </p>
            </div>
          </div>

          {canManage ? (
            <>
              <div className="winner-select-grid compact">
                {(["A", "B"] as const).map((side) => {
                  const ids = side === "A" ? focusedMatch.teamAPlayerIds : focusedMatch.teamBPlayerIds;
                  const teamLabel = formatPairNames(ids, playerName);
                  const isPicked = effectiveWinner === side;
                  const isLockedByPoints = Boolean(pointsWinnerHint && pointsWinnerHint !== side);
                  return (
                    <motion.button
                      aria-pressed={isPicked}
                      className={`winner-select-card compact side-${side.toLowerCase()}${isPicked ? " is-picked" : ""}${isLockedByPoints ? " is-locked-out" : ""}`}
                      disabled={isLockedByPoints}
                      key={side}
                      onClick={() => setSelectedWinner(side)}
                      type="button"
                      whileTap={isLockedByPoints ? undefined : { scale: 0.97 }}
                    >
                      <span className="winner-card-top">
                        <span className="winner-card-badge">Team {side}</span>
                        {isPicked && <span className="winner-picked-check"><Check size={13} />Winner</span>}
                        {isLockedByPoints && <span className="winner-locked-note">Points favor Team {pointsWinnerHint}</span>}
                      </span>
                      <strong className="winner-card-names">{teamLabel}</strong>
                    </motion.button>
                  );
                })}
              </div>

              <button
                aria-expanded={showManualPoints}
                className="compact-tool-btn is-quiet live-manual-toggle"
                onClick={() => setShowManualPoints((open) => !open)}
                type="button"
              >
                {showManualPoints ? "Hide score entry" : "Add game scores (optional)"}
              </button>
              {showManualPoints && (
                <GamePointsEditor
                  gamesLabel={liveScoreSummary?.gamesLabel}
                  onAddGame={() => setLiveGameRows((prev) => [...prev, { teamAPoints: "", teamBPoints: "" }])}
                  onChangeRow={(idx, side, value) => updateGameScoreRow(setLiveGameRows, idx, side, value)}
                  onClear={resetLiveScore}
                  onRemoveGame={(idx) => setLiveGameRows((prev) => prev.filter((_, i) => i !== idx))}
                  rows={liveGameRows}
                  teamANames={formatPairNames(focusedMatch.teamAPlayerIds, playerName)}
                  teamBNames={formatPairNames(focusedMatch.teamBPlayerIds, playerName)}
                />
              )}

              <div className="live-complete-actions compact">
                <button
                  className="button button-primary compact-cta full-width-cta"
                  disabled={!effectiveWinner || isCompletingMatch}
                  onClick={() => void handleCompleteMatch()}
                  type="button"
                >
                  <Check size={15} />
                  {isCompletingMatch
                    ? "Confirming…"
                    : effectiveWinner
                      ? `Confirm ${formatPairNames(effectiveWinner === "A" ? focusedMatch.teamAPlayerIds : focusedMatch.teamBPlayerIds, playerName)} won`
                      : "Tap winner above"}
                </button>
                <button
                  className="compact-danger-link"
                  onClick={() => setConfirmDialog({ kind: "remove_live", match: focusedMatch })}
                  type="button"
                >
                  <Trash2 size={13} />Cancel match (₹0)
                </button>
              </div>
            </>
          ) : (
            <div className="workflow-match-teams">
              <div className="workflow-team-summary team-a">
                <strong>{formatPairNames(focusedMatch.teamAPlayerIds, playerName)}</strong>
              </div>
              <span className="workflow-versus">VS</span>
              <div className="workflow-team-summary team-b">
                <strong>{formatPairNames(focusedMatch.teamBPlayerIds, playerName)}</strong>
              </div>
            </div>
          )}
        </section>
      )}

      {/* PHASE 3 & SINGLE MATCH DETAIL VIEW (ONLY THIS MATCH INFORMATION) */}
      {(showOutcomeOnly || (isPastMatchView && focusedMatch)) && (() => {
        const displayMatch = isPastMatchView ? focusedMatch : sessionMatches.find((m) => outcomeSnapshot?.kind === "completed" && m.id === outcomeSnapshot.matchId) ?? null;
        const isRemoved = outcomeSnapshot?.kind === "removed" || displayMatch?.status === "abandoned";
        const matchNumber = outcomeSnapshot?.matchNumber ?? displayMatch?.matchNumber ?? 0;
        const format = displayMatch ? getMatchFormat(displayMatch) : outcomeSnapshot?.format ?? "2v2";
        const teamANames = displayMatch ? formatPairNames(displayMatch.teamAPlayerIds, playerName) : "";
        const teamBNames = displayMatch ? formatPairNames(displayMatch.teamBPlayerIds, playerName) : "";
        const stake = outcomeSnapshot?.kind === "completed"
          ? outcomeSnapshot.stakePaise
          : displayMatch
            ? getMatchStakePerPlayerPaise(displayMatch)
            : 0;
        const winnerSide = outcomeSnapshot?.kind === "completed"
          ? outcomeSnapshot.winningTeam
          : displayMatch?.winningTeam ?? null;
        const recordedScores = displayMatch?.gameScores
          ?? (outcomeSnapshot?.kind === "completed" ? outcomeSnapshot.gameScores : []);
        const scoreSummary = summarizeGameScores(recordedScores);
        const oppositeSide: "A" | "B" = winnerSide === "A" ? "B" : "A";
        const standingsById = new Map(standingsRows.map((row) => [row.playerId, row]));
        const matchPointDiffA = scoreSummary ? scoreSummary.pointsA - scoreSummary.pointsB : null;
        const participantRecords = displayMatch && !isRemoved
          ? [
            ...displayMatch.teamAPlayerIds.map((id) => ({
              playerId: id,
              name: playerName(id),
              side: "A" as const,
              won: winnerSide === "A",
              pointDiff: matchPointDiffA,
              standing: standingsById.get(id) ?? null,
            })),
            ...displayMatch.teamBPlayerIds.map((id) => ({
              playerId: id,
              name: playerName(id),
              side: "B" as const,
              won: winnerSide === "B",
              pointDiff: matchPointDiffA === null ? null : -matchPointDiffA,
              standing: standingsById.get(id) ?? null,
            })),
          ]
          : [];
        const isInlinePointsVisible = canManage && !isRemoved && displayMatch && (showPostPointsEditor || recordedScores.length === 0);

        return (
          <section className="workflow-panel compact-panel outcome-standings-panel">
            {!isRemoved && displayMatch ? (
              <>
                <div className="compact-panel-head">
                  <div>
                    <h2>Match #{matchNumber} · {format}</h2>
                    <p className="compact-sub">{formatPaise(stake)} stake per player</p>
                  </div>
                  {canManage && recordedScores.length > 0 && !showPostPointsEditor && (
                    <button
                      aria-label="Edit game points"
                      className="compact-tool-btn"
                      onClick={() => {
                        setPostGameRows(toEditableGameRows(recordedScores));
                        setShowPostPointsEditor(true);
                      }}
                      type="button"
                    >
                      <Pencil size={12} />Edit scores
                    </button>
                  )}
                </div>

                <div className="result-board">
                  {(["A", "B"] as const).map((side) => {
                    const won = winnerSide === side;
                    const names = side === "A" ? teamANames : teamBNames;
                    const games = scoreSummary ? (side === "A" ? scoreSummary.gamesA : scoreSummary.gamesB) : null;
                    const points = scoreSummary ? (side === "A" ? scoreSummary.pointsA : scoreSummary.pointsB) : null;
                    return (
                      <motion.div
                        animate={{ opacity: 1, y: 0 }}
                        className={`result-team side-${side.toLowerCase()}${won ? " is-winner" : " is-loser"}`}
                        initial={{ opacity: 0, y: 10 }}
                        key={side}
                        transition={{ delay: won ? 0.05 : 0.15, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                      >
                        <i aria-hidden="true" className="result-dot" />
                        <span className="result-team-text">
                          <strong>
                            {names}
                            {won && (
                              <motion.span
                                animate={{ opacity: 1, rotate: 0, scale: 1 }}
                                className="result-trophy"
                                initial={{ opacity: 0, rotate: -25, scale: 0.2 }}
                                transition={{ damping: 12, delay: 0.35, stiffness: 260, type: "spring" }}
                              >
                                <Trophy aria-hidden="true" size={15} />
                              </motion.span>
                            )}
                          </strong>
                          <small>Team {side}{points !== null ? ` · ${points} pts` : ""}</small>
                        </span>
                        {games !== null ? (
                          <b className="result-games">{games}</b>
                        ) : (
                          <span className={`result-tag ${won ? "is-won" : "is-lost"}`}>{won ? "Won" : "Lost"}</span>
                        )}
                      </motion.div>
                    );
                  })}
                </div>

                {/* Aligned Game-by-Game Score Breakdown */}
                {recordedScores.length > 0 && !showPostPointsEditor && (
                  <div className="match-games-table">
                    <div className="match-games-head">
                      <span>Game</span>
                      <span className="team-a-text">{teamANames}</span>
                      <span className="team-b-text">{teamBNames}</span>
                    </div>
                    {recordedScores.map((game) => {
                      const aWonGame = game.teamAPoints > game.teamBPoints;
                      const bWonGame = game.teamBPoints > game.teamAPoints;
                      return (
                        <div className="match-game-row" key={game.gameNumber}>
                          <span className="game-num-label">Game {game.gameNumber}</span>
                          <span className={`game-score-cell${aWonGame ? " is-win-a" : ""}`}>{game.teamAPoints}</span>
                          <span className={`game-score-cell${bWonGame ? " is-win-b" : ""}`}>{game.teamBPoints}</span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {isHydrated && winnerSide && dismissedBanterId !== displayMatch.id && (
                  <BanterStrip
                    autoPlayVideo={outcomeSnapshot?.kind === "completed"}
                    onDismiss={() => setDismissedBanterId(displayMatch.id)}
                    pick={pickMatchBanter({
                      matchId: displayMatch.id,
                      winnerNames: winnerSide === "A" ? teamANames : teamBNames,
                      loserNames: winnerSide === "A" ? teamBNames : teamANames,
                      gamesWon: scoreSummary ? (winnerSide === "A" ? scoreSummary.gamesA : scoreSummary.gamesB) : 0,
                      gamesLost: scoreSummary ? (winnerSide === "A" ? scoreSummary.gamesB : scoreSummary.gamesA) : 0,
                      hasScores: Boolean(scoreSummary),
                    })}
                  />
                )}
              </>
            ) : (
              <div className="outcome-hero compact is-removed">
                <div className="outcome-hero-copy">
                  <h2>Match #{matchNumber} removed</h2>
                  <p>₹0 payouts recorded.</p>
                </div>
              </div>
            )}

            {/* Always-Visible Optional Points Card on Completed Match */}
            {isInlinePointsVisible && displayMatch && (
              <GamePointsEditor
                isSaving={isSavingPostPoints}
                onAddGame={() => setPostGameRows((prev) => [...prev, { teamAPoints: "", teamBPoints: "" }])}
                onCancel={recordedScores.length > 0 ? () => setShowPostPointsEditor(false) : undefined}
                onChangeRow={(idx, side, value) => updateGameScoreRow(setPostGameRows, idx, side, value)}
                onClear={() => setPostGameRows([{ teamAPoints: "", teamBPoints: "" }])}
                onRemoveGame={(idx) => setPostGameRows((prev) => prev.filter((_, i) => i !== idx))}
                onSave={() => void handleSavePostPoints(displayMatch)}
                rows={postGameRows}
                subtitle="Saves set scores and point differential for player stats."
                teamANames={formatPairNames(displayMatch.teamAPlayerIds, playerName)}
                teamBNames={formatPairNames(displayMatch.teamBPlayerIds, playerName)}
              />
            )}

            {/* Session record: what this match did to each player's money and balance. */}
            {participantRecords.length > 0 && (
              <div className="record-card">
                <div className="waiting-pool-head">
                  <strong>Session record</strong>
                  <span>{stake > 0 ? "This match → balance" : "Wins and losses"}</span>
                </div>
                <ul className="record-list">
                  {[...participantRecords]
                    .sort((x, y) => Number(y.won) - Number(x.won) || x.name.localeCompare(y.name))
                    .map((item, index) => {
                      const wins = item.standing?.wins ?? (item.won ? 1 : 0);
                      const losses = item.standing?.losses ?? (item.won ? 0 : 1);
                      const delta = stake > 0 ? (item.won ? stake : -stake) : 0;
                      const after = item.standing?.netPaise ?? delta;
                      const before = after - delta;
                      return (
                        <motion.li
                          animate={{ opacity: 1, x: 0 }}
                          className={`record-row ${item.won ? "is-won" : "is-lost"}`}
                          initial={{ opacity: 0, x: -10 }}
                          key={item.playerId}
                          transition={{ delay: 0.2 + index * 0.07, duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                        >
                          <span className="record-who">
                            <strong>{item.name}</strong>
                            <small>{wins}W–{losses}L this session</small>
                          </span>
                          {stake > 0 ? (
                            <>
                              <span className="record-delta">{signedPaise(delta)}</span>
                              <span className="record-balance" aria-label={`Balance ${signedPaise(before)} to ${signedPaise(after)}`}>
                                <span className="record-before">{signedPaise(before)}</span>
                                <ArrowRight aria-hidden="true" size={12} />
                                <b className={after > 0 ? "is-up" : after < 0 ? "is-down" : ""}><CountUp from={before} paise={after} /></b>
                              </span>
                            </>
                          ) : (
                            <span className={`result-tag ${item.won ? "is-won" : "is-lost"}`}>{item.won ? "Won" : "Lost"}</span>
                          )}
                        </motion.li>
                      );
                    })}
                </ul>
              </div>
            )}

            {canManage && !isRemoved && displayMatch && (
              <div className="compact-secondary-row">
                <button
                  className="compact-tool-btn"
                  onClick={() => setConfirmDialog({ kind: "switch_winner", match: displayMatch, winningTeam: oppositeSide })}
                  type="button"
                >
                  Switch winner
                </button>
                <button
                  className="compact-tool-btn danger-action"
                  onClick={() => setConfirmDialog({ kind: "delete_completed", match: displayMatch })}
                  type="button"
                >
                  <Trash2 size={12} />Remove
                </button>
              </div>
            )}

            <div className="bottom-cta-pair">
              <button className="button button-secondary compact-cta" onClick={onBackToSession} type="button">
                <ArrowLeft size={14} />Back
              </button>
              {canManage && liveMatches.length < 2 && session.status !== "completed" && session.status !== "cancelled" && (
                <button
                  className="button button-primary compact-cta"
                  onClick={() => {
                    setOutcomeSnapshot(null);
                    setSelectedWinner(null);
                    applyFairSuggestion(matchFormat, [...livePlayerIds, ...sittingOutIds], []);
                    onSelectNewMatch();
                  }}
                  type="button"
                >
                  <Plus size={14} />Add match #{nextMatchNumber}
                </button>
              )}
            </div>
          </section>
        );
      })()}

      {/* PRE-START MATCH POPUP */}
      <dialog
        aria-labelledby="prestart-match-title"
        className="prestart-dialog"
        ref={preStartDialogRef}
        onCancel={(event) => {
          event.preventDefault();
          setPreStartOpen(false);
        }}
        onClick={(event) => {
          const dialog = preStartDialogRef.current;
          if (!dialog) return;
          const r = dialog.getBoundingClientRect();
          const isOutside = event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom;
          const shouldClose = preStartPressedOutsideRef.current && isOutside;
          preStartPressedOutsideRef.current = false;
          if (shouldClose) setPreStartOpen(false);
        }}
        onPointerDown={(event) => {
          const dialog = preStartDialogRef.current;
          if (!dialog) return;
          const r = dialog.getBoundingClientRect();
          preStartPressedOutsideRef.current =
            event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom;
        }}
      >
        <div className="prestart-dialog-head">
          <div>
            <h2 id="prestart-match-title">Start Match #{nextMatchNumber}?</h2>
          </div>
          <button
            aria-label="Close confirmation"
            className="icon-button"
            onClick={() => setPreStartOpen(false)}
            type="button"
          >
            <X size={16} />
          </button>
        </div>

        <div className="prestart-matchup-box">
          <div className="prestart-team team-a">
            <small>Team A</small>
            <strong>{formatPairNames(validDraftA, playerName)}</strong>
          </div>
          <span className="prestart-vs">VS</span>
          <div className="prestart-team team-b">
            <small>Team B</small>
            <strong>{formatPairNames(validDraftB, playerName)}</strong>
          </div>
        </div>
        <p className="prestart-stake-line">
          {matchFormat} · <strong>{formatPaise(stakePreviewPaise)}</strong> per player
        </p>

        <div className="prestart-stands-box">
          <span className="prestart-stands-label">Current standing</span>
          <div className="prestart-stands-list">
            {[
              ...validDraftA.map((id) => ({ id, side: "Team A" })),
              ...validDraftB.map((id) => ({ id, side: "Team B" })),
            ].map(({ id, side }) => {
              const standing = describeStanding(netByPlayerId.get(id) ?? 0);
              return (
                <div className="prestart-stand-row" key={id}>
                  <div>
                    <strong>{playerName(id)}</strong>
                    <small>{side}</small>
                  </div>
                  <span className={`stand-pill is-${standing.tone}`}>{standing.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="modal-actions">
          <button
            className="button button-secondary compact-cta"
            onClick={() => setPreStartOpen(false)}
            type="button"
          >
            Edit teams
          </button>
          <button
            className="button button-primary compact-cta"
            disabled={isStartingMatch}
            onClick={() => void confirmAndStartMatch()}
            type="button"
          >
            <Check size={14} />
            {isStartingMatch ? "Starting…" : "Start match"}
          </button>
        </div>
      </dialog>

      <ConfirmDialog
        confirmLabel={confirmDialog?.kind === "switch_winner" ? "Switch winner" : "Remove match"}
        description={
          confirmDialog?.kind === "switch_winner"
            ? `Switch Match #${confirmDialog.match.matchNumber} winner to ${formatPairNames(confirmDialog.winningTeam === "A" ? confirmDialog.match.teamAPlayerIds : confirmDialog.match.teamBPlayerIds, playerName)}?`
            : confirmDialog
              ? `Remove Match #${confirmDialog.match.matchNumber} with ₹0 payouts?`
              : ""
        }
        onCancel={() => setConfirmDialog(null)}
        onConfirm={() => void handleConfirmAction()}
        open={confirmDialog !== null}
        title={confirmDialog?.kind === "switch_winner" ? "Switch winner?" : "Remove match?"}
        tone={confirmDialog?.kind === "switch_winner" ? "primary" : "danger"}
      />
    </div>
  );
}
