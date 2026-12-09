"use client";

import { ArrowRight, Check, X } from "lucide-react";
import type { FormEvent } from "react";
import PlayerSelect from "@/components/player-select";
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

export function createSessionDraft(bookedByPlayerId: string): SessionDraft {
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
  onChangeBookerName,
  onPickExistingBooker,
  onContinueWithBooker,
  onUpdateDraft,
  onSelectBookerId,
  onSave,
  onClose,
}: {
  step: "booker" | "details";
  editingSession: BadmintonSession | null;
  draft: SessionDraft | null;
  bookerName: string;
  error: string;
  activePlayers: Player[];
  onChangeBookerName: (name: string) => void;
  onPickExistingBooker: (player: Player) => void;
  onContinueWithBooker: (event: FormEvent<HTMLFormElement>) => void;
  onUpdateDraft: <Key extends keyof SessionDraft>(key: Key, value: SessionDraft[Key]) => void;
  onSelectBookerId: (bookedByPlayerId: string) => void;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
  onClose: () => void;
}) {
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section aria-labelledby="session-dialog-title" aria-modal="true" className="modal session-modal" role="dialog">
        {step === "booker" ? (
          <>
            <div className="modal-heading">
              <div>
                <p className="eyebrow">STEP 1 OF 2 · COURT BOOKING</p>
                <h2 id="session-dialog-title">Who booked the court?</h2>
                <p>Tap an existing player or enter a new name.</p>
              </div>
              <button aria-label="Close dialog" className="icon-button" onClick={onClose} type="button"><X size={17} /></button>
            </div>
            {activePlayers.length > 0 && (
              <div className="booker-quick-section">
                <span className="booker-quick-label">Quick pick from roster</span>
                <div className="booker-chip-grid">
                  {activePlayers.slice(0, 8).map((player) => (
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
            <form onSubmit={onContinueWithBooker}>
              <div className="field">
                <label htmlFor="session-booker-name">
                  {activePlayers.length > 0 ? "Or type a player’s name" : "Court booked by"}
                </label>
                <input
                  autoComplete="name"
                  autoFocus={activePlayers.length === 0}
                  id="session-booker-name"
                  maxLength={40}
                  onChange={(event) => onChangeBookerName(event.target.value)}
                  placeholder="Enter the booker’s name"
                  value={bookerName}
                />
                <span className="field-hint">Existing players are reused automatically.</span>
              </div>
              {error && <p className="form-error" role="alert">{error}</p>}
              <div className="modal-actions">
                <button className="button button-secondary" onClick={onClose} type="button">Cancel</button>
                <button className="button button-primary" type="submit"><ArrowRight size={15} />Continue</button>
              </div>
            </form>
          </>
        ) : draft && (
          <>
            <div className="modal-heading">
              <div>
                <p className="eyebrow">STEP 2 OF 2 · SESSION DETAILS</p>
                <h2 id="session-dialog-title">{editingSession ? "Edit session" : "Create a session"}</h2>
                <p>Set the date, time, court cost, and default match amount.</p>
              </div>
              <button aria-label="Close dialog" className="icon-button" onClick={onClose} type="button"><X size={17} /></button>
            </div>
            <form onSubmit={saveFormPrevent(onSave)}>
              <div className="field">
                <label htmlFor="session-name">Session name <span className="field-hint">Optional</span></label>
                <input id="session-name" maxLength={80} onChange={(event) => onUpdateDraft("name", event.target.value)} placeholder="Sunday Badminton" value={draft.name} />
              </div>
              <div className="session-form-grid">
                <div className="field">
                  <label htmlFor="session-date">Date</label>
                  <SessionDatePicker id="session-date" onChange={(date) => onUpdateDraft("sessionDate", date)} value={draft.sessionDate} />
                </div>
                <div className="field">
                  <label htmlFor="session-booker">Court booked by</label>
                  <PlayerSelect
                    ariaLabel="Court booked by"
                    id="session-booker"
                    onChange={onSelectBookerId}
                    options={activePlayers.map((player) => ({ value: player.id, label: player.name }))}
                    value={draft.bookedByPlayerId}
                  />
                </div>
                <div className="field">
                  <label htmlFor="session-start">Starts</label>
                  <SessionTimePicker id="session-start" label="Starts" onChange={(time) => onUpdateDraft("startTime", time)} value={draft.startTime} />
                </div>
                <div className="field">
                  <label htmlFor="session-end">Ends</label>
                  <SessionTimePicker id="session-end" label="Ends" onChange={(time) => onUpdateDraft("endTime", time)} value={draft.endTime} />
                </div>
                <div className="field">
                  <label htmlFor="court-cost">Court cost (₹)</label>
                  <input id="court-cost" inputMode="decimal" onChange={(event) => onUpdateDraft("courtCost", event.target.value)} placeholder="600" value={draft.courtCost} />
                </div>
                <div className="field">
                  <label htmlFor="default-match-amount">Default match amount (₹)</label>
                  <input id="default-match-amount" inputMode="decimal" onChange={(event) => onUpdateDraft("defaultBet", event.target.value)} placeholder="50" value={draft.defaultBet} />
                  <span className="field-hint">Per individual pairing.</span>
                </div>
              </div>
              {!editingSession && <p className="session-create-next-step">Attending players will be selected and confirmed after this booking is created.</p>}
              {error && <p className="form-error" role="alert">{error}</p>}
              <div className="modal-actions">
                <button className="button button-secondary" onClick={onClose} type="button">Cancel</button>
                <button className="button button-primary" type="submit"><Check size={15} />{editingSession ? "Save changes" : "Create session"}</button>
              </div>
            </form>
          </>
        )}
      </section>
    </div>
  );
}

function saveFormPrevent(handler: (event: FormEvent<HTMLFormElement>) => void) {
  return (event: FormEvent<HTMLFormElement>) => handler(event);
}
