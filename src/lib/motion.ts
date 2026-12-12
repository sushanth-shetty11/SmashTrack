/**
 * Shared motion tokens. Animate only `transform` and `opacity`; reduced motion is handled globally by
 * `<MotionConfig reducedMotion="user">` in the app shell (and by the CSS rule in globals.css).
 */
import type { Transition, Variants } from "motion/react";

export const springs = {
  /** Default UI spring: buttons, chips, small movements. */
  ui: { type: "spring", stiffness: 400, damping: 30 },
  /** Bottom sheets and large panels: settles without a visible bounce. */
  sheet: { type: "spring", stiffness: 380, damping: 36, mass: 0.9 },
  /** Score changes and celebratory pops: a little bounce. */
  pop: { type: "spring", stiffness: 520, damping: 22 },
} as const satisfies Record<string, Transition>;

export const durations = { fast: 0.15, base: 0.2, slow: 0.3 } as const;

/** Decelerating ease for fades and slides. */
export const easeOut = [0.22, 1, 0.36, 1] as const;

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: durations.base, ease: easeOut } },
};

/** Only the first few items stagger, so long lists never feel slow. */
export const MAX_STAGGERED_ITEMS = 8;
export const STAGGER_STEP_SECONDS = 0.03;

export function staggerDelay(index: number): number {
  return Math.min(Math.max(index, 0), MAX_STAGGERED_ITEMS) * STAGGER_STEP_SECONDS;
}
