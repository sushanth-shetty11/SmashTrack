"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { haptic } from "@/lib/haptics";

export type QuickMenuItem = { label: string; onSelect: () => void; disabled?: boolean };

const LONG_PRESS_MS = 450;
const MOVE_TOLERANCE_PX = 8;

/**
 * Long-press (touch or mouse) on a chip opens a small menu of shortcuts. A normal tap still runs the chip's
 * own action, and every shortcut must also exist elsewhere in the UI (this is a convenience, not the only way).
 * Spread `bind` onto the chip button; render `menu` inside a `position: relative` wrapper.
 */
export function useChipQuickMenu(items: QuickMenuItem[]) {
  const [open, setOpen] = useState(false);
  const timer = useRef<number | null>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const suppressClick = useRef(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  function cancel() {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    origin.current = null;
  }

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      if (event instanceof PointerEvent && wrapRef.current?.contains(event.target as Node)) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  useEffect(() => cancel, []);

  const bind = {
    onPointerDown: (event: ReactPointerEvent) => {
      suppressClick.current = false;
      origin.current = { x: event.clientX, y: event.clientY };
      timer.current = window.setTimeout(() => {
        suppressClick.current = true;
        haptic("tap");
        setOpen(true);
        cancel();
      }, LONG_PRESS_MS);
    },
    onPointerMove: (event: ReactPointerEvent) => {
      if (!origin.current) return;
      if (Math.hypot(event.clientX - origin.current.x, event.clientY - origin.current.y) > MOVE_TOLERANCE_PX) cancel();
    },
    onPointerUp: cancel,
    onPointerLeave: cancel,
    onPointerCancel: cancel,
    onContextMenu: (event: { preventDefault: () => void }) => event.preventDefault(),
    // Capture phase: a long press must not also fire the chip's normal tap action.
    onClickCapture: (event: { preventDefault: () => void; stopPropagation: () => void }) => {
      if (suppressClick.current) {
        suppressClick.current = false;
        event.preventDefault();
        event.stopPropagation();
      }
    },
  };

  const menu = (
    <div ref={wrapRef}>
      <AnimatePresence>
        {open && (
          <motion.div
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="chip-quick-menu"
            exit={{ opacity: 0, scale: 0.95, y: -4 }}
            initial={{ opacity: 0, scale: 0.95, y: -4 }}
            role="menu"
            transition={{ duration: 0.14 }}
          >
            {items.map((item) => (
              <button
                className="chip-quick-item"
                disabled={item.disabled}
                key={item.label}
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
                role="menuitem"
                type="button"
              >
                {item.label}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );

  return { bind, menu };
}
