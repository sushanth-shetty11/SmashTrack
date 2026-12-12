"use client";

import { Check, X } from "lucide-react";
import { AnimatePresence } from "motion/react";
import Modal from "@/components/modal";

export default function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  tone = "primary",
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}) {
  return (
    <AnimatePresence>
      {open && (
        <Modal busy={busy} className="confirm-modal" labelledBy="confirm-dialog-title" onClose={onCancel}>
          <div className="modal-heading">
            <div>
              <h2 id="confirm-dialog-title">{title}</h2>
              <p>{description}</p>
            </div>
            <button
              aria-label="Close dialog"
              className="icon-button"
              disabled={busy}
              onClick={onCancel}
              type="button"
            >
              <X size={17} />
            </button>
          </div>
          <div className="modal-actions">
            <button className="button button-secondary" disabled={busy} onClick={onCancel} type="button">
              {cancelLabel}
            </button>
            <button
              className={`button ${tone === "danger" ? "button-danger" : "button-primary"}`}
              disabled={busy}
              onClick={onConfirm}
              type="button"
            >
              <Check size={15} />
              {busy ? "Working…" : confirmLabel}
            </button>
          </div>
        </Modal>
      )}
    </AnimatePresence>
  );
}
