"use client";

import { motion, useDragControls, type PanInfo } from "motion/react";
import {
  useCallback,
  useEffect,
  useRef,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { springs, durations, easeOut } from "@/lib/motion";

const MOBILE_QUERY = "(max-width: 760px)";

function subscribeToMobile(callback: () => void) {
  const query = window.matchMedia(MOBILE_QUERY);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

/** True on phone-width screens, where modals present as bottom sheets. */
export function useIsSheet(): boolean {
  return useSyncExternalStore(
    subscribeToMobile,
    () => window.matchMedia(MOBILE_QUERY).matches,
    () => false,
  );
}

const FOCUSABLE = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

/**
 * Accessible dialog that presents as a bottom sheet on phones (drag the handle down to dismiss) and as a
 * centred dialog on larger screens. Traps focus, closes on Escape / backdrop press, and restores focus on close.
 *
 * Render it inside `<AnimatePresence>` (or conditionally under one) so the exit animation can play.
 */
export default function Modal({
  labelledBy,
  onClose,
  busy = false,
  className = "",
  children,
}: {
  labelledBy: string;
  onClose: () => void;
  /** While busy the dialog cannot be dismissed. */
  busy?: boolean;
  /** Extra classes for the panel, e.g. `session-modal`. */
  className?: string;
  children: ReactNode;
}) {
  const isSheet = useIsSheet();
  const panelRef = useRef<HTMLElement>(null);
  const dragControls = useDragControls();
  const pressedBackdropRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const busyRef = useRef(busy);

  useEffect(() => {
    onCloseRef.current = onClose;
    busyRef.current = busy;
  });

  const requestClose = useCallback(() => {
    if (!busyRef.current) onCloseRef.current();
  }, []);

  // Focus management: move focus in on open, give it back on close.
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) {
      const first = panel.querySelector<HTMLElement>("[autofocus], input, textarea, select")
        ?? panel.querySelector<HTMLElement>(FOCUSABLE);
      (first ?? panel).focus({ preventScroll: true });
    }
    return () => {
      if (previouslyFocused && document.contains(previouslyFocused)) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        requestClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [requestClose]);

  function trapFocus(event: ReactKeyboardEvent<HTMLElement>) {
    if (event.key !== "Tab") return;
    const panel = panelRef.current;
    if (!panel) return;
    const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
    if (items.length === 0) {
      event.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function handleDragEnd(_event: PointerEvent | MouseEvent | TouchEvent, info: PanInfo) {
    if (info.offset.y > 110 || info.velocity.y > 650) requestClose();
  }

  return (
    <motion.div
      animate={{ opacity: 1 }}
      className="modal-backdrop"
      exit={{ opacity: 0 }}
      initial={{ opacity: 0 }}
      onPointerDown={(event) => {
        pressedBackdropRef.current = event.target === event.currentTarget;
      }}
      onPointerUp={(event) => {
        const shouldClose = pressedBackdropRef.current && event.target === event.currentTarget;
        pressedBackdropRef.current = false;
        if (shouldClose) requestClose();
      }}
      transition={{ duration: durations.base, ease: easeOut }}
    >
      <motion.section
        animate={isSheet ? { y: 0 } : { opacity: 1, scale: 1, y: 0 }}
        aria-labelledby={labelledBy}
        aria-modal="true"
        className={`modal ${className}`.trim()}
        drag={isSheet ? "y" : false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragControls={dragControls}
        dragElastic={{ top: 0, bottom: 0.7 }}
        dragListener={false}
        dragSnapToOrigin
        exit={isSheet ? { y: "100%" } : { opacity: 0, scale: 0.98, y: 12 }}
        initial={isSheet ? { y: "100%" } : { opacity: 0, scale: 0.98, y: 18 }}
        onDragEnd={handleDragEnd}
        onKeyDown={trapFocus}
        ref={panelRef}
        role="dialog"
        tabIndex={-1}
        transition={isSheet ? springs.sheet : springs.ui}
      >
        {isSheet && (
          // Only the handle starts a drag, so scrolling the sheet content never fights the gesture.
          <div
            aria-hidden="true"
            className="sheet-handle"
            onPointerDown={(event) => dragControls.start(event)}
          />
        )}
        {children}
      </motion.section>
    </motion.div>
  );
}
