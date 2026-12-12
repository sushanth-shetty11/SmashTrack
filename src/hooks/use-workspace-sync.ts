"use client";

import { useEffect, useRef, useState } from "react";
import { apiJson, MAX_BACKOFF_MS, MAX_SERVER_RETRIES, waitForOnlineOrTimeout, type SyncResult } from "@/lib/api-client";
import {
  dropWaitingByKey,
  enqueueRequest,
  loadQueue,
  removeRequest,
  saveQueue,
  syncQueueStorageKey,
  type QueuedMethod,
  type QueuedRequest,
} from "@/lib/sync-queue";
import type { WorkspaceBootstrap, WorkspaceData } from "@/lib/workspace-types";

/**
 * Owns the workspace data and everything that keeps it in step with the server:
 * optimistic patches, a persisted FIFO queue of background mutations (retry with backoff, replay after a
 * reload), and full refreshes. Screens call `patchWorkspaceData` for the instant update and
 * `queueGroupSync` for the request that makes it permanent.
 */
export function useWorkspaceSync(
  initialBootstrap: WorkspaceBootstrap,
  showToast: (message: string, tone?: "success" | "error" | "info") => void,
) {
  const [bootstrap, setBootstrap] = useState<WorkspaceBootstrap>(initialBootstrap);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [storageError, setStorageError] = useState("");
  const queueRef = useRef<QueuedRequest[]>([]);
  const inFlightIdRef = useRef<string | null>(null);
  const drainRef = useRef<Promise<void> | null>(null);
  const authPausedRef = useRef(false);
  const refreshGroupAfterDrainRef = useRef<string | null>(null);
  const queueUserIdRef = useRef<string | null>(initialBootstrap.user?.id ?? null);

  function patchWorkspaceData(updater: (current: WorkspaceData) => WorkspaceData) {
    setBootstrap((current) => ({
      ...current,
      data: updater(current.data),
    }));
  }

  async function refreshWorkspace(targetGroupId?: string | null): Promise<{ ok: boolean; authenticated: boolean; error?: string }> {
    const query = targetGroupId ? `?groupId=${encodeURIComponent(targetGroupId)}` : "";
    try {
      const response = await fetch(`/api/workspace${query}`, { cache: "no-store" });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        return { ok: false, authenticated: false, error: body.error ?? "Could not load workspace." };
      }
      const next = (await response.json()) as WorkspaceBootstrap;
      setBootstrap(next);
      return { ok: true, authenticated: Boolean(next.user) };
    } catch {
      const offline = typeof navigator !== "undefined" && !navigator.onLine;
      return {
        ok: false,
        authenticated: false,
        error: offline
          ? "No internet connection. Reconnect and try again."
          : "Could not reach the server or database. Make sure the backend and database are running.",
      };
    }
  }

  function updateQueue(next: QueuedRequest[]) {
    queueRef.current = next;
    const userId = queueUserIdRef.current;
    if (userId && typeof window !== "undefined") {
      saveQueue(window.localStorage, syncQueueStorageKey(userId), next);
    }
    setPendingSyncCount(next.length);
  }

  /**
   * Send one queued request. Transient failures (offline, 5xx) keep the optimistic local state and retry
   * with backoff; permanent (4xx) failures are returned so the caller can roll back.
   */
  async function sendQueued(item: QueuedRequest): Promise<SyncResult> {
    let result: SyncResult = await apiJson(item.url, { method: item.method, body: item.body });
    let serverAttempts = 0;
    let backoffMs = 1000;
    while (!result.ok && (result.kind === "network" || result.kind === "server")) {
      if (result.kind === "server") {
        serverAttempts += 1;
        if (serverAttempts > MAX_SERVER_RETRIES) break;
      }
      setStorageError(
        result.kind === "network"
          ? "Connection problem — retrying…"
          : "Server is busy — retrying…",
      );
      await waitForOnlineOrTimeout(backoffMs);
      backoffMs = Math.min(backoffMs * 2, MAX_BACKOFF_MS);
      result = await apiJson(item.url, { method: item.method, body: item.body });
    }
    return result;
  }

  /** Process the persisted queue in strict FIFO order, one request at a time. */
  function startDrain() {
    if (drainRef.current) return;
    const run = (async () => {
      while (queueRef.current.length > 0) {
        const item = queueRef.current[0];
        inFlightIdRef.current = item.id;
        const result = await sendQueued(item);
        inFlightIdRef.current = null;

        if (!result.ok && result.kind === "auth") {
          // Keep the request stored and stop; the next change (or reload) retries it.
          authPausedRef.current = true;
          setStorageError("Your session expired. Reload or sign in again to sync your changes.");
          return;
        }

        updateQueue(removeRequest(queueRef.current, item.id));
        if (result.ok) {
          setStorageError("");
        } else {
          setStorageError(result.error);
          showToast(result.error, "error");
          refreshGroupAfterDrainRef.current = item.groupId;
        }
      }
      // Reload once the queue is empty so a rejected change is rolled back without discarding later queued edits.
      const refreshGroup = refreshGroupAfterDrainRef.current;
      refreshGroupAfterDrainRef.current = null;
      if (refreshGroup) await refreshWorkspace(refreshGroup);
    })().catch(() => {
      inFlightIdRef.current = null;
      setStorageError("Could not sync changes. They are saved and will retry.");
    });
    drainRef.current = run;
    void run.finally(() => {
      drainRef.current = null;
      // Pick up anything enqueued while the drain was finishing.
      if (queueRef.current.length > 0 && !authPausedRef.current) startDrain();
    });
  }

  /** Queue a background Supabase mutation as plain data (persisted, replayed after a reload). */
  function queueGroupSync(
    groupId: string,
    request: { url: string; method: QueuedMethod; body: unknown },
    coalesceKey?: string,
  ) {
    authPausedRef.current = false;
    const item: QueuedRequest = {
      id: crypto.randomUUID(),
      groupId,
      url: request.url,
      method: request.method,
      body: JSON.stringify(request.body),
      ...(coalesceKey ? { coalesceKey } : {}),
    };
    updateQueue(enqueueRequest(queueRef.current, item, inFlightIdRef.current));
    startDrain();
  }

  /** Drop queued (not yet sent) requests with this coalesce key, e.g. a stale draft patch. */
  function dropQueuedByKey(coalesceKey: string) {
    updateQueue(dropWaitingByKey(queueRef.current, coalesceKey, inFlightIdRef.current));
  }

  /** Resolve once the queue has been sent (used before signing out). */
  async function waitForQueueToDrain() {
    await drainRef.current;
  }

  // Pending changes live in localStorage, so closing the tab is safe: they replay on the next load.
  const queueUserId = bootstrap.user?.id ?? null;
  useEffect(() => {
    queueUserIdRef.current = queueUserId;
    if (!queueUserId || typeof window === "undefined") return;
    const stored = loadQueue(window.localStorage, syncQueueStorageKey(queueUserId));
    if (stored.length === 0) return;
    const knownIds = new Set(queueRef.current.map((item) => item.id));
    updateQueue([...stored.filter((item) => !knownIds.has(item.id)), ...queueRef.current]);
    refreshGroupAfterDrainRef.current = bootstrap.activeGroup?.id ?? null;
    authPausedRef.current = false;
    startDrain();
    // Replay once per signed-in user; later enqueues drive the queue themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queueUserId]);

  return {
    bootstrap,
    pendingSyncCount,
    storageError,
    setStorageError,
    patchWorkspaceData,
    refreshWorkspace,
    queueGroupSync,
    dropQueuedByKey,
    waitForQueueToDrain,
  };
}
