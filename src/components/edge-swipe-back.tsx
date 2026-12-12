"use client";

import { animate, type MotionValue } from "motion/react";
import { useRef } from "react";
import { springs } from "@/lib/motion";

const EDGE_WIDTH_PX = 22;
const COMMIT_DISTANCE_PX = 90;
const COMMIT_VELOCITY_PX_PER_MS = 0.5;

/**
 * An invisible strip on the left edge of the screen. Dragging right from it moves the page with the
 * finger (through `offset`) and goes back when released far or fast enough. Touch screens only.
 */
export default function EdgeSwipeBack({
  enabled,
  offset,
  onBack,
}: {
  enabled: boolean;
  offset: MotionValue<number>;
  onBack: () => void;
}) {
  const start = useRef<{ x: number; time: number } | null>(null);

  if (!enabled) return null;

  function release(commit: boolean) {
    start.current = null;
    if (commit) {
      onBack();
      // The page transition takes over from here; ease the finger offset away alongside it.
      animate(offset, 0, { duration: 0.22, ease: "easeOut" });
    } else {
      animate(offset, 0, springs.ui);
    }
  }

  return (
    <div
      aria-hidden="true"
      className="edge-swipe-zone"
      onPointerCancel={() => release(false)}
      onPointerDown={(event) => {
        if (event.pointerType === "mouse") return;
        event.currentTarget.setPointerCapture(event.pointerId);
        start.current = { x: event.clientX, time: event.timeStamp };
      }}
      onPointerMove={(event) => {
        if (!start.current) return;
        const distance = Math.max(0, event.clientX - start.current.x);
        // Resist slightly so the page feels attached to the finger rather than detached from it.
        offset.set(distance * 0.9);
      }}
      onPointerUp={(event) => {
        if (!start.current) return;
        const distance = Math.max(0, event.clientX - start.current.x);
        const elapsed = Math.max(1, event.timeStamp - start.current.time);
        release(distance > COMMIT_DISTANCE_PX || (distance > 40 && distance / elapsed > COMMIT_VELOCITY_PX_PER_MS));
      }}
      style={{ width: EDGE_WIDTH_PX }}
    />
  );
}
