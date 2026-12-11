"use client";

import { Check, Trash2, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { playerFormSchema, skillNames, type Player } from "@/lib/players";

export function PlayerFormDialog({
  editingPlayerId,
  initialName,
  initialSkillRating,
  initialIsActive,
  onClose,
  onSave,
}: {
  editingPlayerId: string | null;
  initialName: string;
  initialSkillRating: number;
  initialIsActive: boolean;
  onClose: () => void;
  onSave: (draft: { name: string; skillRating: number; isActive: boolean }) => boolean;
}) {
  const [playerName, setPlayerName] = useState(initialName);
  const [skillRating, setSkillRating] = useState(initialSkillRating);
  const [isActive, setIsActive] = useState(initialIsActive);
  const [formError, setFormError] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = playerFormSchema.safeParse({ name: playerName, skillRating });
    if (!result.success) {
      setFormError(result.error.issues[0]?.message ?? "Check the player details.");
      return;
    }
    const saved = onSave({ name: result.data.name, skillRating: result.data.skillRating, isActive });
    if (!saved) {
      setFormError("Could not save the player. Check browser storage and try again.");
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section aria-labelledby="player-dialog-title" aria-modal="true" className="modal" role="dialog">
        <div className="modal-heading">
          <div>
            <h2 id="player-dialog-title">{editingPlayerId ? "Edit player" : "Add a player"}</h2>
            <p>Add someone to your roster and choose a skill level to help balance teams.</p>
          </div>
          <button aria-label="Close dialog" className="icon-button" onClick={onClose} type="button">
            <X size={17} />
          </button>
        </div>
        <form onSubmit={handleSubmit}>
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
          {editingPlayerId && (
            <div className="field">
              <label className="checkbox-inline" htmlFor="player-active">
                <input
                  checked={isActive}
                  id="player-active"
                  onChange={(event) => setIsActive(event.target.checked)}
                  type="checkbox"
                />
                <span>Active in group roster</span>
              </label>
            </div>
          )}
          {formError && <p className="form-error" role="alert">{formError}</p>}
          <div className="modal-actions">
            <button className="button button-secondary" onClick={onClose} type="button">Cancel</button>
            <button className="button button-primary" type="submit">
              <Check size={15} />{editingPlayerId ? "Save changes" : "Add player"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export function DeletePlayerDialog({
  player,
  blocker,
  error,
  onClose,
  onConfirm,
}: {
  player: Player;
  blocker: string;
  error: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section aria-labelledby="delete-player-title" aria-modal="true" className="modal" role="dialog">
        <div className="modal-heading">
          <div>
            <h2 id="delete-player-title">Delete {player.name}?</h2>
            <p>Upcoming sessions will remove this player from attendance. Past match and payment history stays, but may show “Removed player”.</p>
          </div>
          <button aria-label="Close dialog" className="icon-button" onClick={onClose} type="button">
            <X size={17} />
          </button>
        </div>
        {blocker && <p className="form-error" role="alert">{blocker}</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="modal-actions">
          <button className="button button-secondary" onClick={onClose} type="button">Cancel</button>
          <button className="button button-secondary delete-player-confirm" disabled={Boolean(blocker)} onClick={onConfirm} type="button">
            <Trash2 size={15} />Delete player
          </button>
        </div>
      </section>
    </div>
  );
}
