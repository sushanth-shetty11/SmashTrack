/**
 * Pure helpers for the persisted background-sync queue.
 *
 * Every optimistic mutation is stored as plain data (not a closure) so it survives a closed tab
 * and can be replayed on the next load. All server routes accept client-generated ids, so replaying
 * a request that already reached the server is safe.
 */

export type QueuedMethod = "POST" | "PATCH" | "PUT" | "DELETE";

export type QueuedRequest = {
  id: string;
  groupId: string;
  url: string;
  method: QueuedMethod;
  /** JSON-encoded request body. */
  body: string;
  /** Requests sharing a key supersede each other while still waiting (latest wins, original position kept). */
  coalesceKey?: string;
};

export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const STORAGE_PREFIX = "smashtrack:sync-queue:v1:";
const METHODS: readonly string[] = ["POST", "PATCH", "PUT", "DELETE"];

export function syncQueueStorageKey(userId: string): string {
  return `${STORAGE_PREFIX}${userId}`;
}

function isQueuedRequest(value: unknown): value is QueuedRequest {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === "string"
    && typeof item.groupId === "string"
    && typeof item.url === "string"
    && item.url.startsWith("/api/")
    && typeof item.method === "string"
    && METHODS.includes(item.method)
    && typeof item.body === "string"
    && (item.coalesceKey === undefined || typeof item.coalesceKey === "string");
}

/** Read the stored queue, dropping anything malformed (corrupt or tampered storage never crashes the app). */
export function loadQueue(storage: StorageLike, key: string): QueuedRequest[] {
  try {
    const raw = storage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isQueuedRequest);
  } catch {
    return [];
  }
}

/** Persist the queue; returns false if storage is unavailable or full. */
export function saveQueue(storage: StorageLike, key: string, queue: QueuedRequest[]): boolean {
  try {
    if (queue.length === 0) {
      storage.removeItem(key);
    } else {
      storage.setItem(key, JSON.stringify(queue));
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Add a request. A request whose coalesceKey matches a waiting (not in-flight) one replaces it in place,
 * so a burst of edits to the same record sends only the latest state.
 */
export function enqueueRequest(
  queue: QueuedRequest[],
  request: QueuedRequest,
  inFlightId: string | null,
): QueuedRequest[] {
  if (request.coalesceKey) {
    const index = queue.findIndex(
      (item) => item.coalesceKey === request.coalesceKey && item.id !== inFlightId,
    );
    if (index !== -1) {
      const next = [...queue];
      next[index] = { ...request, id: queue[index].id };
      return next;
    }
  }
  return [...queue, request];
}

export function removeRequest(queue: QueuedRequest[], id: string): QueuedRequest[] {
  return queue.filter((item) => item.id !== id);
}

/** Drop waiting (not in-flight) requests with this coalesce key, e.g. a stale draft patch superseded by a match start. */
export function dropWaitingByKey(
  queue: QueuedRequest[],
  coalesceKey: string,
  inFlightId: string | null,
): QueuedRequest[] {
  return queue.filter((item) => item.coalesceKey !== coalesceKey || item.id === inFlightId);
}
