"use client";

import { Check, Minus, Plus, X } from "lucide-react";
import { haptic } from "@/lib/haptics";

export type EditableGameRow = {
  teamAPoints: string;
  teamBPoints: string;
};

type Side = "teamAPoints" | "teamBPoints";

function toNumber(value: string): number | null {
  return value.trim() === "" ? null : Number(value);
}

/**
 * Enter finished game scores: one card per game with a big tappable number for each team,
 * − / + steppers and a typed fallback. Used both when completing a match and when editing one.
 */
export default function GamePointsEditor({
  rows,
  onChangeRow,
  onAddGame,
  onRemoveGame,
  gamesLabel,
  onClear,
  onCancel,
  onSave,
  isSaving = false,
  title = "Game scores",
  subtitle = "Optional. Games are played to 11.",
  teamANames = "Team A",
  teamBNames = "Team B",
}: {
  rows: EditableGameRow[];
  onChangeRow: (index: number, side: Side, value: string) => void;
  onAddGame: () => void;
  onRemoveGame: (index: number) => void;
  gamesLabel?: string | null;
  onClear?: () => void;
  onCancel?: () => void;
  onSave?: () => void;
  isSaving?: boolean;
  title?: string;
  subtitle?: string;
  teamANames?: string;
  teamBNames?: string;
}) {
  const hasAnyValue = rows.some((r) => r.teamAPoints || r.teamBPoints);

  function step(index: number, side: Side, delta: number) {
    const current = toNumber(rows[index][side]) ?? 0;
    const next = Math.min(30, Math.max(0, current + delta));
    haptic("tap");
    onChangeRow(index, side, String(next));
  }

  return (
    <div className="score-entry">
      <div className="score-entry-head">
        <div>
          <strong>{title}</strong>
          <small>{subtitle}</small>
        </div>
        <div className="score-game-tools">
          {onClear && hasAnyValue && (
            <button className="compact-tool-btn is-quiet" onClick={onClear} type="button">Clear all</button>
          )}
          {onCancel && (
            <button className="compact-tool-btn is-quiet" onClick={onCancel} type="button">Cancel</button>
          )}
        </div>
      </div>

      <div className="sg-columns" aria-hidden="true">
        <span />
        <span className="side-a">{teamANames}</span>
        <span className="side-b">{teamBNames}</span>
        <span />
      </div>

      {rows.map((row, idx) => {
        const a = toNumber(row.teamAPoints);
        const b = toNumber(row.teamBPoints);
        const lead = a !== null && b !== null && a !== b ? (a > b ? "a" : "b") : null;
        const hasValue = Boolean(row.teamAPoints || row.teamBPoints);
        const canRemove = rows.length > 1;
        return (
          <div className="sg-row" key={idx}>
            <span className="sg-label">G{idx + 1}</span>
            {(["teamAPoints", "teamBPoints"] as const).map((side) => {
              const key = side === "teamAPoints" ? "a" : "b";
              const names = key === "a" ? teamANames : teamBNames;
              return (
                <div className={`sg-stepper side-${key}${lead === key ? " is-leading" : ""}`} key={side}>
                  <button
                    aria-label={`Remove a point from ${names}, game ${idx + 1}`}
                    disabled={(toNumber(row[side]) ?? 0) <= 0}
                    onClick={() => step(idx, side, -1)}
                    type="button"
                  >
                    <Minus size={14} />
                  </button>
                  <input
                    aria-label={`Game ${idx + 1} ${names} points`}
                    inputMode="numeric"
                    onChange={(e) => onChangeRow(idx, side, e.target.value)}
                    onFocus={(e) => e.currentTarget.select()}
                    placeholder="–"
                    value={row[side]}
                  />
                  <button
                    aria-label={`Add a point to ${names}, game ${idx + 1}`}
                    onClick={() => step(idx, side, 1)}
                    type="button"
                  >
                    <Plus size={14} />
                  </button>
                </div>
              );
            })}
            {canRemove || hasValue ? (
              <button
                aria-label={canRemove ? `Remove game ${idx + 1}` : "Clear game scores"}
                className="sg-x"
                onClick={() => {
                  if (canRemove) {
                    onRemoveGame(idx);
                  } else {
                    onChangeRow(idx, "teamAPoints", "");
                    onChangeRow(idx, "teamBPoints", "");
                  }
                }}
                type="button"
              >
                <X size={14} />
              </button>
            ) : <span />}
          </div>
        );
      })}

      <div className="score-entry-foot">
        {rows.length < 7 && (
          <button className="compact-tool-btn" onClick={onAddGame} type="button">
            <Plus size={12} />Add game
          </button>
        )}
        {gamesLabel && <span className="score-hint-pill">Games {gamesLabel}</span>}
        {onSave && (
          <button className="button button-primary compact-btn" disabled={isSaving} onClick={onSave} type="button">
            <Check size={13} />{isSaving ? "Saving…" : "Save scores"}
          </button>
        )}
      </div>
    </div>
  );
}
