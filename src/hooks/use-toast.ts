"use client";

import { useCallback, useRef, useState } from "react";
import { haptic } from "@/lib/haptics";

const TOAST_DURATION_MS = 2200;
const TOAST_WITH_ACTION_MS = 4000;
/** Errors are longer and need to be read, so they stay a little longer. */
const TOAST_ERROR_MS = 3500;

export type ToastTone = "success" | "error" | "info";

export type ToastAction = { label: string; onClick: () => void };

export type ToastOptions = {
  /** A button on the toast, such as Undo. Tapping it also dismisses the toast. */
  action?: ToastAction;
  durationMs?: number;
};

export type ToastItem = {
  id: string;
  message: string;
  tone: ToastTone;
  durationMs: number;
  action?: ToastAction;
};

export function useToast() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((current) => current.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback((message: string, tone: ToastTone = "success", options?: ToastOptions) => {
    if (tone === "error") haptic("error");
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const durationMs = options?.durationMs ?? (options?.action ? TOAST_WITH_ACTION_MS : tone === "error" ? TOAST_ERROR_MS : TOAST_DURATION_MS);
    setToasts((current) => [...current.slice(-1), { id, message, tone, durationMs, action: options?.action }]);
    const timer = setTimeout(() => {
      timersRef.current.delete(id);
      setToasts((current) => current.filter((item) => item.id !== id));
    }, durationMs);
    timersRef.current.set(id, timer);
  }, []);

  return { toasts, showToast, dismissToast };
}
