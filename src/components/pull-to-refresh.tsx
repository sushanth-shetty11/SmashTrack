"use client";

import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { useEffect, useRef, useState } from "react";
import ShuttleIcon from "@/components/shuttle-icon";
import { haptic } from "@/lib/haptics";
import { springs } from "@/lib/motion";

const MAX_PULL_PX = 96;
const TRIGGER_PX = 64;
const HOLD_PX = 56;

/**
 * Pull down from the top of the page to refresh. A shuttlecock follows the finger, spins while loading.
 * Touch screens only; it renders nothing but the indicator.
 */
export default function PullToRefresh({
  enabled,
  onRefresh,
}: {
  enabled: boolean;
  onRefresh: () => Promise<void>;
}) {
  const pull = useMotionValue(0);
  const indicatorY = useTransform(pull, [0, MAX_PULL_PX], [-44, 20]);
  const opacity = useTransform(pull, [0, 24, MAX_PULL_PX], [0, 0.6, 1]);
  const rotate = useTransform(pull, [0, MAX_PULL_PX], [0, 300]);
  const [refreshing, setRefreshing] = useState(false);
  const refreshingRef = useRef(false);
  const onRefreshRef = useRef(onRefresh);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  });

  useEffect(() => {
    if (!enabled || !window.matchMedia("(pointer: coarse)").matches) return;

    let startX = 0;
    let startY = 0;
    let tracking = false;
    let pulling = false;
    let crossedTrigger = false;

    const onStart = (event: TouchEvent) => {
      // Only from the very top, never under a dialog, and not while already refreshing.
      if (window.scrollY > 0 || refreshingRef.current || document.querySelector(".modal-backdrop")) return;
      startX = event.touches[0].clientX;
      startY = event.touches[0].clientY;
      tracking = true;
      pulling = false;
      crossedTrigger = false;
    };

    const onMove = (event: TouchEvent) => {
      if (!tracking) return;
      const deltaY = event.touches[0].clientY - startY;
      const deltaX = event.touches[0].clientX - startX;
      if (!pulling) {
        if (deltaY > 10 && deltaY > Math.abs(deltaX) * 1.5) pulling = true;
        else if (deltaY < 0 || Math.abs(deltaX) > 24) tracking = false;
      }
      if (!pulling) return;
      const distance = Math.min(deltaY * 0.5, MAX_PULL_PX);
      pull.set(distance);
      if (!crossedTrigger && distance >= TRIGGER_PX) {
        crossedTrigger = true;
        haptic("tap");
      } else if (crossedTrigger && distance < TRIGGER_PX) {
        crossedTrigger = false;
      }
    };

    const onEnd = async () => {
      if (!tracking) return;
      tracking = false;
      if (!pulling) return;
      pulling = false;
      if (pull.get() < TRIGGER_PX) {
        animate(pull, 0, springs.ui);
        return;
      }
      refreshingRef.current = true;
      setRefreshing(true);
      animate(pull, HOLD_PX, springs.ui);
      try {
        await onRefreshRef.current();
      } finally {
        refreshingRef.current = false;
        setRefreshing(false);
        animate(pull, 0, springs.ui);
      }
    };

    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, [enabled, pull]);

  if (!enabled) return null;

  return (
    <motion.div
      aria-hidden="true"
      className="ptr-indicator"
      style={{ opacity, y: indicatorY }}
    >
      <motion.span className={refreshing ? "ptr-spin" : undefined} style={{ display: "inline-flex", rotate: refreshing ? undefined : rotate }}>
        <ShuttleIcon size={22} />
      </motion.span>
    </motion.div>
  );
}
