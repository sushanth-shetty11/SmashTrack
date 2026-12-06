import type { ZodType } from "zod";

const STORE_EVENT = "smashtrack:local-store-change";

export function createLocalStore<T>(key: string, schema: ZodType<T>, fallback: T) {
  let snapshot: T | undefined;
  let hasSnapshot = false;

  function getSnapshot(): T {
    if (typeof window === "undefined") return fallback;
    if (hasSnapshot) return snapshot as T;

    try {
      const saved = window.localStorage.getItem(key);
      const parsed: unknown = saved ? JSON.parse(saved) : fallback;
      const result = schema.safeParse(parsed);
      snapshot = result.success ? result.data : fallback;
    } catch {
      snapshot = fallback;
    }
    hasSnapshot = true;
    return snapshot as T;
  }

  function subscribe(onStoreChange: () => void) {
    if (typeof window === "undefined") return () => undefined;
    const handleChange = () => {
      hasSnapshot = false;
      onStoreChange();
    };
    window.addEventListener("storage", handleChange);
    window.addEventListener(STORE_EVENT, handleChange);
    return () => {
      window.removeEventListener("storage", handleChange);
      window.removeEventListener(STORE_EVENT, handleChange);
    };
  }

  function update(updater: (current: T) => T) {
    const next = updater(getSnapshot());
    window.localStorage.setItem(key, JSON.stringify(next));
    snapshot = next;
    hasSnapshot = true;
    window.dispatchEvent(new Event(STORE_EVENT));
  }

  return { getSnapshot, getServerSnapshot: () => fallback, subscribe, update };
}
