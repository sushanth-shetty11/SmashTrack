"use client";

import { ArrowRight, Check, Undo2 } from "lucide-react";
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
      <div className="tr-main">
        <div className="tr-route">
          <span className="tr-from">{fromName}</span>
          <motion.span
            animate={{ opacity: 1, x: 0 }}
            initial={{ opacity: 0, x: -6 }}
            style={{ display: "inline-flex" }}
            transition={{ delay: 0.12 + (index === undefined ? 0 : Math.min(index, 8) * 0.03), duration: 0.25, ease: "easeOut" }}
          >
            <ArrowRight aria-hidden="true" size={13} />
          </motion.span>
          <span className="tr-to">{toName}</span>
        </div>
        <b className="tr-amount">{formatPaise(amountPaise)}</b>
      </div>
      <div className="tr-action">
        {isPaid ? (
          <>
            <span aria-label="Paid" className="tr-paid" role="img">
              <svg aria-hidden="true" fill="none" height="14" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" viewBox="0 0 24 24" width="14">
                <motion.path animate={{ pathLength: 1 }} d="M4 12.5l5 5L20 6.5" initial={{ pathLength: 0 }} transition={{ duration: 0.3, ease: "easeOut" }} />
              </svg>
            </span>
            {canManage && onUndo && (
              <button className="tr-undo" onClick={onUndo} type="button">Undo</button>
            )}
          </>
        ) : canManage && onMarkPaid ? (
          <motion.button
            className="tr-mark"
            onClick={() => {
              haptic("paid");
              onMarkPaid();
            }}
            type="button"
            whileTap={{ scale: 0.94 }}
          >
            Mark paid
          </motion.button>
        ) : (
          <span className="tr-due">Due</span>
        )}
      </div>
    </motion.div>
    </SwipeRow>
  );
}
