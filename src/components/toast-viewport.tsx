"use client";

import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { CSSProperties } from "react";
import type { ToastItem } from "@/hooks/use-toast";
import { springs } from "@/lib/motion";

export default function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  return (
    <div aria-live="polite" className="toast-viewport">
      <AnimatePresence initial={false}>
        {toasts.map((toast) => (
          <motion.div
            animate={{ opacity: 1, y: 0, scale: 1 }}
            className={`toast-item toast-${toast.tone}`}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.6}
            exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.15 } }}
            initial={{ opacity: 0, y: 14, scale: 0.97 }}
            key={toast.id}
            layout
            onDragEnd={(_event, info) => {
              if (Math.abs(info.offset.x) > 80 || Math.abs(info.velocity.x) > 500) onDismiss(toast.id);
            }}
            role="status"
            style={{ "--toast-duration": `${toast.durationMs}ms` } as CSSProperties}
            transition={springs.ui}
          >
            {toast.tone === "error" ? (
              <AlertCircle aria-hidden="true" size={16} />
            ) : toast.tone === "info" ? (
              <Info aria-hidden="true" size={16} />
            ) : (
              <CheckCircle2 aria-hidden="true" size={16} />
            )}
            <span>{toast.message}</span>
            {toast.action && (
              <button
                className="toast-action"
                onClick={() => {
                  toast.action?.onClick();
                  onDismiss(toast.id);
                }}
                type="button"
              >
                {toast.action.label}
              </button>
            )}
            <button
              aria-label="Dismiss notification"
              className="toast-close"
              onClick={() => onDismiss(toast.id)}
              type="button"
            >
              <X size={14} />
            </button>
            <span aria-hidden="true" className="toast-progress" />
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
