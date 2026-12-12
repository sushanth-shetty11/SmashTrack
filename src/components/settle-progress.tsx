"use client";

import { motion } from "motion/react";
import { Check } from "lucide-react";
import AnimatedNumber from "@/components/animated-number";
import { formatPaise } from "@/lib/finance";
import { easeOut } from "@/lib/motion";

/** "₹X of ₹Y settled" bar that fills as payments are recorded; turns into an "All square" state at 100%. */
export default function SettleProgress({ settledPaise, totalPaise }: { settledPaise: number; totalPaise: number }) {
  if (totalPaise <= 0) return null;
  const fraction = Math.min(1, Math.max(0, settledPaise / totalPaise));
  const done = settledPaise >= totalPaise;

  return (
    <div className={`settle-progress${done ? " is-done" : ""}`}>
      <div
        aria-label={`${formatPaise(settledPaise)} of ${formatPaise(totalPaise)} settled`}
        aria-valuemax={100}
        aria-valuemin={0}
        aria-valuenow={Math.round(fraction * 100)}
        className="settle-progress-track"
        role="progressbar"
      >
        <motion.div
          animate={{ scaleX: fraction }}
          className="settle-progress-fill"
          initial={{ scaleX: 0 }}
          transition={{ duration: 0.5, ease: easeOut }}
        />
      </div>
      <span className="settle-progress-text">
        {done ? (
          <>
            <motion.span
              animate={{ scale: 1, opacity: 1 }}
              initial={{ scale: 0.4, opacity: 0 }}
              style={{ display: "inline-flex" }}
              transition={{ type: "spring", stiffness: 520, damping: 18 }}
            >
              <Check size={13} />
            </motion.span>
            All square
          </>
        ) : (
          <>
            <AnimatedNumber animateOnMount={false} format={formatPaise} value={settledPaise} /> of {formatPaise(totalPaise)} settled
          </>
        )}
      </span>
    </div>
  );
}
