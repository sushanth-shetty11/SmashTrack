"use client";

import { motion, useMotionValue, useTransform } from "motion/react";
import { useRef, type ReactNode } from "react";
import { haptic } from "@/lib/haptics";
import { springs, staggerDelay, durations, easeOut } from "@/lib/motion";

export type SwipeAction = {
  label: string;
  icon: ReactNode;
  tone: "good" | "danger";
  onTrigger: () => void;
};

const COMMIT_DISTANCE_PX = 96;
const COMMIT_VELOCITY_PX_PER_S = 600;

/**
 * Wraps a row so it can be swiped to reveal an action: swipe right for `swipeRight`, left for `swipeLeft`.
 * Swiping is a shortcut only; every action must also exist as a normal button inside the row.
 * Pass `index` to fade the row in with the shared list stagger.
 */
export default function SwipeRow({
  children,
  swipeRight,
  swipeLeft,
  index,
  className = "",
}: {
  children: ReactNode;
  swipeRight?: SwipeAction;
  swipeLeft?: SwipeAction;
  index?: number;
  className?: string;
}) {
  const x = useMotionValue(0);
  const rightReveal = useTransform(x, [0, 40, COMMIT_DISTANCE_PX], [0, 0.5, 1]);
  const leftReveal = useTransform(x, [-COMMIT_DISTANCE_PX, -40, 0], [1, 0.5, 0]);
  const wasDragged = useRef(false);

  const staggered = index !== undefined;

  return (
    <motion.div
      animate={{ opacity: 1, y: 0 }}
      className={`swipe-row ${className}`.trim()}
      initial={staggered ? { opacity: 0, y: 8 } : false}
      transition={{ duration: durations.base, ease: easeOut, delay: staggered ? staggerDelay(index) : 0 }}
    >
      {swipeRight && (
        <motion.div aria-hidden="true" className={`swipe-bg swipe-bg-start tone-${swipeRight.tone}`} style={{ opacity: rightReveal }}>
          {swipeRight.icon}
          <span>{swipeRight.label}</span>
        </motion.div>
      )}
      {swipeLeft && (
        <motion.div aria-hidden="true" className={`swipe-bg swipe-bg-end tone-${swipeLeft.tone}`} style={{ opacity: leftReveal }}>
          <span>{swipeLeft.label}</span>
          {swipeLeft.icon}
        </motion.div>
      )}
      <motion.div
        className="swipe-content"
        drag={swipeRight || swipeLeft ? "x" : false}
        dragConstraints={{ left: 0, right: 0 }}
        dragDirectionLock
        dragElastic={{ left: swipeLeft ? 0.5 : 0, right: swipeRight ? 0.5 : 0 }}
        dragSnapToOrigin
        // A drag that ends over a button must not also click it.
        onClickCapture={(event) => {
          if (wasDragged.current) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
        onDragEnd={(_event, info) => {
          const fast = Math.abs(info.velocity.x) > COMMIT_VELOCITY_PX_PER_S;
          if (swipeRight && (info.offset.x > COMMIT_DISTANCE_PX || (fast && info.offset.x > 40))) {
            haptic("tap");
            swipeRight.onTrigger();
          } else if (swipeLeft && (info.offset.x < -COMMIT_DISTANCE_PX || (fast && info.offset.x < -40))) {
            haptic("tap");
            swipeLeft.onTrigger();
          }
          // Let the click that follows pointer-up be ignored, then allow clicks again.
          window.setTimeout(() => { wasDragged.current = false; }, 0);
        }}
        onDragStart={() => { wasDragged.current = true; }}
        style={{ x }}
        transition={springs.ui}
      >
        {children}
      </motion.div>
    </motion.div>
  );
}
