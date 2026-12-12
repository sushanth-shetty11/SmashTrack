"use client";

import { useCallback, useMemo, useSyncExternalStore, type SetStateAction } from "react";
import type { EditableGameRow } from "@/components/game-points-editor";

const BLANK_ROW: EditableGameRow = { teamAPoints: "", teamBPoints: "" };
const storageKey = (matchId: string) => `smashtrack:live-score:v1:${matchId}`;

type Draft = { rows: EditableGameRow[] };
const EMPTY_DRAFT: Draft = { rows: [BLANK_ROW] };

function isRow(value: unknown): value is EditableGameRow {
  const row = value as EditableGameRow;
  return typeof row?.teamAPoints === "string" && typeof row?.teamBPoints === "string";
}

function parseDraft(raw: string | null): Draft | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { rows?: unknown };
    if (!Array.isArray(parsed.rows) || !parsed.rows.every(isRow)) return null;
    return { rows: parsed.rows.length > 0 ? parsed.rows : [BLANK_ROW] };
  } catch {
    return null;
  }
}

// In-memory copy is the source of truth during a session; localStorage is a best-effort backup, so
// scoring keeps working when storage is full or blocked (private mode).
const memory = new Map<string, string | null>();
const listeners = new Set<() => void>();

function subscribe(callback: () => void) {
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

function readRaw(matchId: string): string | null {
  if (!memory.has(matchId)) {
    try {
      memory.set(matchId, window.localStorage.getItem(storageKey(matchId)));
    } catch {
      memory.set(matchId, null);
    }
  }
  return memory.get(matchId) ?? null;
}

function writeRaw(matchId: string, raw: string | null) {
  memory.set(matchId, raw);
  try {
    if (raw === null) window.localStorage.removeItem(storageKey(matchId));
    else window.localStorage.setItem(storageKey(matchId), raw);
  } catch {
    // Storage unavailable: the in-memory copy still works for this session.
  }
  listeners.forEach((listener) => listener());
}

function isBlank(draft: Draft): boolean {
  return draft.rows.every((row) => !row.teamAPoints && !row.teamBPoints);
}

function save(matchId: string, draft: Draft) {
  writeRaw(matchId, isBlank(draft) ? null : JSON.stringify(draft));
}

/** Remove a finished or cancelled match's saved score. */
export function clearLiveScoreDraft(matchId: string) {
  writeRaw(matchId, null);
}

/**
 * Entered game scores for one live match, kept so they survive leaving the screen, switching between two
 * live matches, or a reload. Pass null when no match is live.
 */
export function useLiveScoreDraft(matchId: string | null) {
  const raw = useSyncExternalStore(
    subscribe,
    () => (matchId ? readRaw(matchId) : null),
    () => null,
  );
  const draft = useMemo(() => parseDraft(raw) ?? EMPTY_DRAFT, [raw]);

  const currentDraft = useCallback((): Draft => {
    if (!matchId) return EMPTY_DRAFT;
    return parseDraft(readRaw(matchId)) ?? EMPTY_DRAFT;
  }, [matchId]);

  const setRows = useCallback((update: SetStateAction<EditableGameRow[]>) => {
    if (!matchId) return;
    const base = currentDraft();
    const rows = typeof update === "function" ? update(base.rows) : update;
    save(matchId, { ...base, rows });
  }, [matchId, currentDraft]);

  const reset = useCallback(() => {
    if (matchId) writeRaw(matchId, null);
  }, [matchId]);

  return { rows: draft.rows, setRows, reset };
}
