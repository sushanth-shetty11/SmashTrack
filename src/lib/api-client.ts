/** Tiny fetch wrapper for the app's `/api/*` routes, with failures classified for the sync queue. */

export type SyncFailure = {
  ok: false;
  error: string;
  /** "network": request never completed; "server": 5xx; "client": 4xx (will never succeed on retry); "auth": 401, keep the request and pause. */
  kind: "network" | "server" | "client" | "auth";
};
export type SyncSuccess<T = unknown> = { ok: true; data: T };
export type SyncResult = { ok: true } | SyncFailure;

export const MAX_SERVER_RETRIES = 6;
export const MAX_BACKOFF_MS = 30_000;

export async function apiJson<T>(url: string, init: RequestInit): Promise<SyncSuccess<T> | SyncFailure> {
  try {
    const response = await fetch(url, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
      },
    });
    const payload = (await response.json().catch(() => ({}))) as T & { error?: string };
    if (!response.ok) {
      return {
        ok: false,
        error: payload.error ?? "Request failed.",
        kind: response.status >= 500 ? "server" : response.status === 401 ? "auth" : "client",
      };
    }
    return { ok: true, data: payload };
  } catch {
    const offline = typeof navigator !== "undefined" && !navigator.onLine;
    return {
      ok: false,
      kind: "network",
      error: offline
        ? "No internet connection. Reconnect and try again."
        : "Could not reach the server or database. Make sure the backend and database are running, then try again.",
    };
  }
}

/** Resolve after `ms`, or sooner when the browser comes back online. */
export function waitForOnlineOrTimeout(ms: number): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") {
      resolve();
      return;
    }
    const finish = () => {
      window.clearTimeout(timer);
      window.removeEventListener("online", finish);
      resolve();
    };
    const timer = window.setTimeout(finish, ms);
    window.addEventListener("online", finish, { once: true });
  });
}
