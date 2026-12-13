"use client";

import { Check, Undo2 } from "lucide-react";
import { motion } from "motion/react";
import SwipeRow from "@/components/swipe-row";
import { formatPaise } from "@/lib/finance";
import { haptic } from "@/lib/haptics";

/** Compact arrow-based settlement row reused across SettlementPage and SessionSummaryView. */
export default function SettlementTransferRow({
  fromName,
  toName,
  amountPaise,
  isPaid = false,
  canManage,
  onMarkPaid,
  onUndo,
  index,
}: {
  fromName: string;
  toName: string;
  amountPaise: number;
  isPaid?: boolean;
  canManage: boolean;
  onMarkPaid?: () => void;
  onUndo?: () => void;
  /** Position in the list, for the entrance stagger. */
  index?: number;
}) {
  const swipeRight = !isPaid && canManage && onMarkPaid
    ? { label: "Mark paid", icon: <Check size={16} />, tone: "good" as const, onTrigger: onMarkPaid }
    : undefined;
  const swipeLeft = isPaid && canManage && onUndo
    ? { label: "Undo", icon: <Undo2 size={16} />, tone: "danger" as const, onTrigger: onUndo }
    : undefined;

  return (
    <SwipeRow index={index} swipeLeft={swipeLeft} swipeRight={swipeRight}>
    <motion.div
      className={`tr${isPaid ? " is-paid" : ""}`}
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      layout
      transition={{ duration: 0.18 }}
    >
      <div aria-label={`${fromName} pays ${toName} ${formatPaise(amountPaise)}`} className="tr-main" role="group">
        <span className="tr-from">{fromName}</span>
        <span aria-hidden="true" className="tr-flow">
          <b className="tr-amount">{formatPaise(amountPaise)}</b>
          <span className="tr-line" />
        </span>
        <span className="tr-to">{toName}</span>
      </div>
      <div className="tr-action">
        {isPaid ? (
          <>
            <span className="tr-state is-paid">
              <span aria-hidden="true" className="tr-paid">
                <svg fill="none" height="14" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" viewBox="0 0 24 24" width="14">
                  <motion.path animate={{ pathLength: 1 }} d="M4 12.5l5 5L20 6.5" initial={{ pathLength: 0 }} transition={{ duration: 0.3, ease: "easeOut" }} />
                </svg>
              </span>
              Paid
            </span>
            {canManage && onUndo && (
              <button className="tr-undo" onClick={onUndo} type="button">Undo</button>
            )}
          </>
        ) : (
          <>
            <span className="tr-state">Due</span>
            {canManage && onMarkPaid && (
              <motion.button
                className="tr-mark"
                data-haptic="off"
                onClick={() => {
                  haptic("paid");
                  onMarkPaid();
                }}
                type="button"
                whileTap={{ scale: 0.94 }}
              >
                Mark paid
              </motion.button>
            )}
          </>
        )}
      </div>
    </motion.div>
    </SwipeRow>
  );
}
