"use client";

import { AlertCircle, Check, Info } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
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
            exit={{ opacity: 0, y: 8, scale: 0.97, transition: { duration: 0.14 } }}
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            key={toast.id}
            layout
            onClick={() => onDismiss(toast.id)}
            onDragEnd={(_event, info) => {
              if (Math.abs(info.offset.x) > 80 || Math.abs(info.velocity.x) > 500) onDismiss(toast.id);
            }}
            role="status"
            transition={springs.ui}
          >
            <span aria-hidden="true" className="toast-icon">
              {toast.tone === "error" ? <AlertCircle size={15} /> : toast.tone === "info" ? <Info size={15} /> : <Check size={15} strokeWidth={3} />}
            </span>
            <span className="toast-message">{toast.message}</span>
            {toast.action && (
              <button
                className="toast-action"
                onClick={(event) => {
                  event.stopPropagation();
                  toast.action?.onClick();
                  onDismiss(toast.id);
                }}
                type="button"
              >
                {toast.action.label}
              </button>
            )}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
