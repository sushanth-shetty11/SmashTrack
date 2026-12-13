"use client";

import { AnimatePresence, motion } from "motion/react";
import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";

type Theme = "light" | "dark";
const STORAGE_KEY = "smashtrack:theme";
const listeners = new Set<() => void>();

function readTheme(): Theme {
  // The boot script in layout.tsx has already set this attribute before first paint.
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0f1a14" : "#FAF5E8");
  try {
    window.localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Private mode: the choice just won't persist.
  }
  listeners.forEach((listener) => listener());
}

/** The current theme and a way to set it, for screens that offer more than the header's quick toggle. */
export function useTheme() {
  const theme = useSyncExternalStore(subscribe, readTheme, () => "light" as Theme);
  return { theme, setTheme };
}

/** Sun/moon button: the icon turns and swaps when the theme changes. */
export default function ThemeToggle({ className = "icon-button" }: { className?: string }) {
  const theme = useSyncExternalStore(subscribe, readTheme, () => "light" as Theme);
  const next: Theme = theme === "dark" ? "light" : "dark";

  return (
    <button
      aria-label={`Switch to ${next} mode`}
      className={className}
      onClick={() => setTheme(next)}
      title={`Switch to ${next} mode`}
      type="button"
    >
      <AnimatePresence initial={false} mode="wait">
        <motion.span
          animate={{ opacity: 1, rotate: 0, scale: 1 }}
          exit={{ opacity: 0, rotate: theme === "dark" ? 90 : -90, scale: 0.6 }}
          initial={{ opacity: 0, rotate: theme === "dark" ? -90 : 90, scale: 0.6 }}
          key={theme}
          style={{ display: "inline-flex" }}
          transition={{ duration: 0.18 }}
        >
          {theme === "dark" ? <Moon size={17} strokeWidth={1.75} /> : <Sun size={17} strokeWidth={1.75} />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}
