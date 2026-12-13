"use client";

import { ArrowRight, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import Modal from "@/components/modal";
import PlayerSelect from "@/components/player-select";
import PlayerSuggestionInput from "@/components/player-suggestion-input";
import SessionDatePicker from "@/components/session-date-picker";
import SessionTimePicker from "@/components/session-time-picker";
import { localDateInputValue, paiseToRupeeInput, type BadmintonSession } from "@/lib/finance";
import { getPlayerInitials, type Player } from "@/lib/players";

export type SessionDraft = {
  name: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  courtCost: string;
  bookedByPlayerId: string;
  defaultBet: string;
  playerIds: string[];
};

export function createSessionDraft(bookedByPlayerId: string, defaultPlayerIds?: string[]): SessionDraft {
  const uniqueIds = defaultPlayerIds && defaultPlayerIds.length > 0
    ? [...new Set([bookedByPlayerId, ...defaultPlayerIds])]
    : [bookedByPlayerId];
  return {
    name: "",
    sessionDate: localDateInputValue(),
    startTime: "19:00",
    endTime: "21:00",
    courtCost: "600",
    bookedByPlayerId,
    defaultBet: "20",
    playerIds: uniqueIds,
  };
}

export function sessionToDraft(session: BadmintonSession): SessionDraft {
  return {
    name: session.name,
    sessionDate: session.sessionDate,
    startTime: session.startTime,
    endTime: session.endTime,
    courtCost: paiseToRupeeInput(session.courtCostPaise),
    bookedByPlayerId: session.bookedByPlayerId,
    defaultBet: paiseToRupeeInput(session.defaultBetPaise),
    playerIds: session.playerIds,
  };
}

export default function SessionEditorModal({
  step,
  editingSession,
  draft,
  bookerName,
  error,
  activePlayers,
  playedPlayerIds,
  onChangeBookerName,
  onPickExistingBooker,
  onContinueWithBooker,
  onUpdateDraft,
  onSelectBookerId,
  onAddInlinePlayer,
  onSave,
  onClose,
}: {
  step: "booker" | "details";
  editingSession: BadmintonSession | null;
  draft: SessionDraft | null;
  bookerName: string;
  error: string;
  activePlayers: Player[];
  /** Players who have already played a match in this session; they cannot be taken off it. */
  playedPlayerIds: ReadonlySet<string>;
  onChangeBookerName: (name: string) => void;
  onPickExistingBooker: (player: Player) => void;
  onContinueWithBooker: (event: FormEvent<HTMLFormElement>) => void;
  onUpdateDraft: <Key extends keyof SessionDraft>(key: Key, value: SessionDraft[Key]) => void;
  onSelectBookerId: (bookedByPlayerId: string) => void;
  onAddInlinePlayer: (name: string) => { ok: true; player: Player } | { ok: false; error: string };
  onSave: (event: FormEvent<HTMLFormElement>) => void;
  onClose: () => void;
}) {
  const [inlinePlayerName, setInlinePlayerName] = useState("");
  const [inlinePlayerError, setInlinePlayerError] = useState("");

  const hasCourtPayments = Boolean(editingSession?.courtPayments.length);
  const isActiveSession = editingSession?.status === "active";

  function toggleAttendee(playerId: string) {
    if (!draft) return;
    if (playerId === draft.bookedByPlayerId) return;
    if (hasCourtPayments) return;
    const isSelected = draft.playerIds.includes(playerId);
    if (isSelected && playedPlayerIds.has(playerId)) return;
    onUpdateDraft(
      "playerIds",
      isSelected
        ? draft.playerIds.filter((id) => id !== playerId)
        : [...draft.playerIds, playerId],
    );
  }

  function handleAddInlinePlayer() {
    if (!draft || hasCourtPayments) return;
    const res = onAddInlinePlayer(inlinePlayerName);
    if (!res.ok) {
      setInlinePlayerError(res.error);
      return;
    }
    setInlinePlayerError("");
    setInlinePlayerName("");
    if (!draft.playerIds.includes(res.player.id)) {
      onUpdateDraft("playerIds", [...draft.playerIds, res.player.id]);
    }
  }

  return (
    <Modal className="session-modal" labelledBy="session-dialog-title" onClose={onClose}>
        {step === "booker" ? (
          <>
            <div className="modal-heading">
              <div>
                <p className="eyebrow">Step 1 of 2 · Court booking</p>
                <h2 id="session-dialog-title">Who booked the court?</h2>
                <p>Tap an existing player or add a new name.</p>
              </div>
              <button aria-label="Close dialog" className="icon-button" onClick={onClose} type="button"><X size={17} /></button>
            </div>
            <form className="session-modal-form" onSubmit={onContinueWithBooker}>
              <div className="modal-scroll-body">
                {activePlayers.length > 0 && (
                  <div className="booker-quick-section">
                    <span className="booker-quick-label">Tap player who paid upfront</span>
                    <div className="booker-chip-grid">
                      {activePlayers.map((player) => (
                        <button
                          className="booker-chip"
                          key={player.id}
                          onClick={() => onPickExistingBooker(player)}
                          type="button"
                        >
                          <span className="player-avatar">{getPlayerInitials(player.name)}</span>
                          <span>{player.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="field">
                  <label htmlFor="session-booker-name">
                    {activePlayers.length > 0 ? "Or add a new player as booker" : "Court booked by"}
                  </label>
                  <input
                    autoComplete="name"
                    id="session-booker-name"
                    maxLength={40}
                    onChange={(event) => onChangeBookerName(event.target.value)}
                    placeholder="Enter the booker’s name…"
                    value={bookerName}
                  />
                  <span className="field-hint">Existing players are reused automatically.</span>
                </div>
                {error && <p className="form-error" role="alert">{error}</p>}
              </div>
              <div className="modal-actions">
                <button className="button button-secondary" onClick={onClose} type="button">Cancel</button>
                <button className="button button-primary" type="submit">Continue<ArrowRight size={15} /></button>
              </div>
            </form>
          </>
        ) : draft && (
          <>
            <div className="modal-heading">
              <div>
                <p className="eyebrow">{editingSession ? "Edit session" : "Step 2 of 2 · Details"}</p>
                <h2 id="session-dialog-title">{editingSession ? "Update session" : "Session details"}</h2>
              </div>
              <button aria-label="Close dialog" className="icon-button" onClick={onClose} type="button"><X size={17} /></button>
            </div>
            <form className="session-modal-form" onSubmit={onSave}>
              <div className="modal-scroll-body">
                <div className="field">
                  <label htmlFor="session-name">Name <span className="field-hint">Auto-named if blank</span></label>
                  <input id="session-name" maxLength={80} onChange={(event) => onUpdateDraft("name", event.target.value)} placeholder="e.g. Evening Smash (optional)…" value={draft.name} />
                </div>
                <section className="sheet-section" aria-label="When">
                  <h3 className="sheet-section-title">When</h3>
                  <div className="field">
                    <label htmlFor="session-date">Date</label>
                    <SessionDatePicker id="session-date" onChange={(date) => onUpdateDraft("sessionDate", date)} value={draft.sessionDate} />
                  </div>
                  <div className="session-form-grid compact-grid">
                    <div className="field">
                      <label htmlFor="session-start">Starts</label>
                      <SessionTimePicker id="session-start" label="Starts" onChange={(time) => onUpdateDraft("startTime", time)} value={draft.startTime} />
                    </div>
                    <div className="field">
                      <label htmlFor="session-end">Ends</label>
                      <SessionTimePicker id="session-end" label="Ends" onChange={(time) => onUpdateDraft("endTime", time)} value={draft.endTime} />
                    </div>
                  </div>
                </section>

                <section className="sheet-section" aria-label="Money">
                  <h3 className="sheet-section-title">Money</h3>
                  <div className="field">
                    <label htmlFor="session-booker">Court paid by</label>
                    <PlayerSelect
                      ariaLabel="Court booked by"
                      disabled={hasCourtPayments || isActiveSession}
                      id="session-booker"
                      onChange={onSelectBookerId}
                      options={activePlayers.map((player) => ({ value: player.id, label: player.name }))}
                      value={draft.bookedByPlayerId}
                    />
                  </div>
                  <div className="session-form-grid compact-grid">
                    <div className="field">
                      <label htmlFor="court-cost">Court cost (₹)</label>
                      <input
                        disabled={hasCourtPayments}
                        id="court-cost"
                        inputMode="decimal"
                        onChange={(event) => onUpdateDraft("courtCost", event.target.value)}
                        placeholder="600"
                        value={draft.courtCost}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="default-match-amount">Bet / player (₹)</label>
                      <input
                        id="default-match-amount"
                        inputMode="decimal"
                        onChange={(event) => onUpdateDraft("defaultBet", event.target.value)}
                        placeholder="20"
                        value={draft.defaultBet}
                      />
                    </div>
                  </div>
                  {Number(draft.courtCost) > 0 && draft.playerIds.length > 0 && (
                    <p className="sheet-hint">
                      Court split: about ₹{Math.round(Number(draft.courtCost) / draft.playerIds.length)} per player across {draft.playerIds.length} players.
                    </p>
                  )}
                </section>

                <section className="sheet-section modal-players-section" aria-label="Players">
                  <div className="modal-players-heading">
                    <h3 className="sheet-section-title">Players · {draft.playerIds.length}</h3>
                    <span>{isActiveSession ? "Tap to add or remove · played players stay" : "Tap to toggle"}</span>
                  </div>
                  <div className="modal-player-chips">
                    {activePlayers.map((player) => {
                      const selected = draft.playerIds.includes(player.id);
                      const isBooker = player.id === draft.bookedByPlayerId;
                      const isLocked = isBooker || hasCourtPayments || (selected && playedPlayerIds.has(player.id));
                      return (
                        <button
                          aria-pressed={selected}
                          className={`player-toggle-chip${selected ? " is-selected" : ""}`}
                          disabled={isLocked}
                          key={player.id}
                          onClick={() => toggleAttendee(player.id)}
                          type="button"
                        >
                          <span className="chip-prefix">{selected ? "✓" : "+"}</span>
                          <span>{player.name}</span>
                          {isBooker && <small>Booker</small>}
                        </button>
                      );
                    })}
                  </div>
                  {!hasCourtPayments && (
                    <PlayerSuggestionInput
                      ariaLabel="Add or reuse player"
                      availablePlayers={activePlayers.filter((p) => !draft.playerIds.includes(p.id))}
                      error={inlinePlayerError}
                      onChange={(next) => {
                        setInlinePlayerName(next);
                        if (inlinePlayerError) setInlinePlayerError("");
                      }}
                      onPickExisting={(player) => {
                        if (!draft.playerIds.includes(player.id)) {
                          onUpdateDraft("playerIds", [...draft.playerIds, player.id]);
                        }
                        setInlinePlayerName("");
                        setInlinePlayerError("");
                      }}
                      onSubmitNew={handleAddInlinePlayer}
                      placeholder="+ Type player name…"
                      showAllWhenEmpty={false}
                      value={inlinePlayerName}
                    />
                  )}
                  {hasCourtPayments && (
                    <span className="field-hint">Court cost, booker, and players are locked because court payments are recorded.</span>
                  )}
                </section>

                {error && <p className="form-error" role="alert">{error}</p>}
              </div>
              <div className="modal-actions">
                <button className="button button-secondary" onClick={onClose} type="button">Cancel</button>
                <button className="button button-primary" type="submit">
                  {editingSession ? "Save" : "Create session"}
                </button>
              </div>
            </form>
          </>
        )}
    </Modal>
  );
}
