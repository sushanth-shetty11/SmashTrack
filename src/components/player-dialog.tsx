"use client";

import { Check, Trash2, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import Modal from "@/components/modal";
import { getPlayerInitials, playerFormSchema, type Player } from "@/lib/players";

export function PlayerFormDialog({
  editingPlayerId,
  initialName,
  initialIsActive,
  onClose,
  onSave,
}: {
  editingPlayerId: string | null;
  initialName: string;
  initialIsActive: boolean;
  onClose: () => void;
  onSave: (draft: { name: string; isActive: boolean }) => boolean;
}) {
  const [playerName, setPlayerName] = useState(initialName);
  const [isActive, setIsActive] = useState(initialIsActive);
  const [formError, setFormError] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = playerFormSchema.safeParse({ name: playerName });
    if (!result.success) {
      setFormError(result.error.issues[0]?.message ?? "Check the player name.");
      return;
    }
    const saved = onSave({ name: result.data.name, isActive });
    if (!saved) {
      setFormError("Could not save the player. Check browser storage and try again.");
    }
  }

  return (
    <Modal labelledBy="player-dialog-title" onClose={onClose}>
        <div className="modal-heading">
          <div>
            <h2 id="player-dialog-title">{editingPlayerId ? "Edit player" : "New player"}</h2>
            <p>{editingPlayerId ? "Rename them or set them inactive." : "They join your roster and can be picked for any session."}</p>
          </div>
          <button aria-label="Close dialog" className="icon-button" onClick={onClose} type="button">
            <X size={17} />
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="player-form-row">
            <span aria-hidden="true" className="player-form-avatar">
              {playerName.trim() ? getPlayerInitials(playerName.trim()) : "?"}
            </span>
            <div className="field">
              <label htmlFor="player-name">Name</label>
              <input
                autoFocus
                autoComplete="off"
                id="player-name"
                maxLength={40}
                onChange={(event) => setPlayerName(event.target.value)}
                placeholder="e.g. Arjun"
                value={playerName}
              />
            </div>
          </div>
          {editingPlayerId && (
            <div className="field">
              <label className="switch-row" htmlFor="player-active">
                <span>
                  <strong>Active</strong>
                  <small>Inactive players stay in history but aren&apos;t offered for new sessions.</small>
                </span>
                <input
                  checked={isActive}
                  className="switch"
                  id="player-active"
                  onChange={(event) => setIsActive(event.target.checked)}
                  role="switch"
                  type="checkbox"
                />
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
    </Modal>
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
    <Modal labelledBy="delete-player-title" onClose={onClose}>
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
    </Modal>
  );
}
