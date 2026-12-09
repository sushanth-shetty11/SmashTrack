"use client";

import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import type { ToastItem } from "@/hooks/use-toast";

export default function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div aria-live="polite" className="toast-viewport">
      {toasts.map((toast) => (
        <div className={`toast-item toast-${toast.tone}`} key={toast.id} role="status">
          {toast.tone === "error" ? (
            <AlertCircle aria-hidden="true" size={16} />
          ) : toast.tone === "info" ? (
            <Info aria-hidden="true" size={16} />
          ) : (
            <CheckCircle2 aria-hidden="true" size={16} />
          )}
          <span>{toast.message}</span>
          <button
            aria-label="Dismiss notification"
            className="toast-close"
            onClick={() => onDismiss(toast.id)}
            type="button"
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
