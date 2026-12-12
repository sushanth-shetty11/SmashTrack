/** Small vibration patterns (ms). Silently does nothing where the Vibration API is unavailable (iOS Safari, desktop). */
const patterns = {
  tap: [10],
  score: [12],
  win: [20, 40, 30],
  paid: [15, 30, 15],
  error: [40, 60, 40],
} as const;

export type HapticPattern = keyof typeof patterns;

export function haptic(pattern: HapticPattern): void {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  try {
    navigator.vibrate([...patterns[pattern]]);
  } catch {
    // Vibration can be blocked by browser policy; it is only an enhancement.
  }
}
