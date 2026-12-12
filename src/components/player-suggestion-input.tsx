"use client";

import { Plus, UserPlus } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useMemo } from "react";
import type { Player } from "@/lib/players";

/**
 * Reusable player-add input that suggests unadded active roster players
 * as you type (or upfront) so existing players are reused instead of duplicated.
 */
export default function PlayerSuggestionInput({
  value,
  onChange,
  onSubmitNew,
  onPickExisting,
  availablePlayers,
  placeholder = "Type player name…",
  ariaLabel = "Add player name",
  addLabel = "Add",
  showAllWhenEmpty = true,
  error,
}: {
  value: string;
  onChange: (next: string) => void;
  onSubmitNew: () => void;
  onPickExisting: (player: Player) => void;
  availablePlayers: readonly Player[];
  placeholder?: string;
  ariaLabel?: string;
  addLabel?: string;
  showAllWhenEmpty?: boolean;
  error?: string;
}) {
  const query = value.trim().toLocaleLowerCase();

  const matchingSuggestions = useMemo(() => {
    if (!query) return showAllWhenEmpty ? availablePlayers.slice(0, 8) : [];
    return availablePlayers
      .filter((p) => p.name.toLocaleLowerCase().includes(query))
      .slice(0, 6);
  }, [availablePlayers, query, showAllWhenEmpty]);

  return (
    <div className="player-suggest-wrap">
      <div className="inline-add-player-row compact">
        <input
          aria-label={ariaLabel}
          maxLength={40}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              if (matchingSuggestions.length === 1 && matchingSuggestions[0].name.toLocaleLowerCase() === query) {
                onPickExisting(matchingSuggestions[0]);
              } else {
                onSubmitNew();
              }
            }
          }}
          placeholder={placeholder}
          value={value}
        />
        <button className="button button-secondary compact-add-btn" onClick={onSubmitNew} type="button">
          <UserPlus size={13} />{addLabel}
        </button>
      </div>

      <AnimatePresence initial={false}>
        {matchingSuggestions.length > 0 && (
          <motion.div
            animate={{ opacity: 1, height: "auto" }}
            className="roster-suggest-block"
            exit={{ opacity: 0, height: 0 }}
            initial={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.16 }}
          >
            <span className="roster-suggest-label">
              {query ? "Existing player match — tap to add" : "From roster"}
            </span>
            <div className="roster-suggest-chips">
              {matchingSuggestions.map((p) => (
                <motion.button
                  className="roster-suggest-chip"
                  key={p.id}
                  onClick={() => onPickExisting(p)}
                  type="button"
                  whileTap={{ scale: 0.95 }}
                >
                  <Plus size={11} />{p.name}
                </motion.button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}
