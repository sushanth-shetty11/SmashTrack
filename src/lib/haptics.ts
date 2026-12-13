/**
 * Haptic feedback. Android and other browsers with the Vibration API use short vibration patterns. iPhones have
 * no Vibration API, but Safari 17.4+ plays a system tick when a hidden `<input type="checkbox" switch>` is toggled
 * from a tap, so that is used there. It only works inside a tap handler; anywhere else it silently does nothing.
 */
const patterns = {
  tap: [10],
  score: [12],
  win: [20, 40, 30],
  paid: [15, 30, 15],
  error: [40, 60, 40],
} as const;

export type HapticPattern = keyof typeof patterns;

/** Ticks to play on iOS for each pattern (spacing in ms). */
const iosTicks: Record<HapticPattern, readonly number[]> = {
  tap: [0],
  score: [0],
  win: [0, 70],
  paid: [0, 70],
  error: [0, 60, 120],
};

const HAPTICS_KEY = "smashtrack:haptics";
const hapticsListeners = new Set<() => void>();

/** Haptics are on unless the person turned them off in Settings. */
export function getHapticsEnabled(): boolean {
  try {
    return window.localStorage.getItem(HAPTICS_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setHapticsEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(HAPTICS_KEY, enabled ? "on" : "off");
  } catch {
    // Private mode: the choice just won't persist.
  }
  hapticsListeners.forEach((listener) => listener());
}

export function subscribeHaptics(listener: () => void): () => void {
  hapticsListeners.add(listener);
  return () => { hapticsListeners.delete(listener); };
}

let iosLabel: HTMLLabelElement | null = null;

function iosTick(): void {
  if (!iosLabel) {
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("switch", "");
    input.id = "haptic-switch";
    input.tabIndex = -1;
    input.setAttribute("aria-hidden", "true");
    const label = document.createElement("label");
    label.htmlFor = input.id;
    label.setAttribute("aria-hidden", "true");
    for (const element of [input, label]) {
      element.style.cssText = "position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none";
    }
    document.body.append(input, label);
    iosLabel = label;
  }
  iosLabel.click();
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

export function haptic(pattern: HapticPattern): void {
  if (typeof navigator === "undefined" || typeof document === "undefined" || prefersReducedMotion() || !getHapticsEnabled()) return;
  try {
    if (typeof navigator.vibrate === "function") {
      navigator.vibrate([...patterns[pattern]]);
      return;
    }
    // No Vibration API: touch devices (iPhone) get the Safari switch tick; desktops get nothing.
    if (window.matchMedia?.("(pointer: coarse)").matches) {
      iosTicks[pattern].forEach((delay, index) => {
        if (index === 0) iosTick();
        else window.setTimeout(iosTick, delay);
      });
    }
  } catch {
    // Haptics are an enhancement; blocked or unsupported is fine.
  }
}
