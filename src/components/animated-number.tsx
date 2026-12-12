"use client";

import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { useEffect } from "react";

/**
 * A number that counts to its value (and re-counts when it changes). `format` turns the raw number into text,
 * e.g. paise into "₹1,250". Screen readers get the final value immediately.
 */
export default function AnimatedNumber({
  value,
  format,
  animateOnMount = true,
  duration = 0.7,
}: {
  value: number;
  format: (value: number) => string;
  /** Count up from zero the first time it appears. */
  animateOnMount?: boolean;
  duration?: number;
}) {
  const reducedMotion = useReducedMotion();
  // Always start from a value the server also renders, so hydration matches.
  const motionValue = useMotionValue(animateOnMount ? 0 : value);
  const text = useTransform(motionValue, (latest) => format(Math.round(latest)));

  useEffect(() => {
    if (reducedMotion) {
      motionValue.set(value);
      return;
    }
    const controls = animate(motionValue, value, { duration, ease: [0.22, 1, 0.36, 1] });
    return () => controls.stop();
  }, [value, reducedMotion, motionValue, duration]);

  return (
    <span aria-label={format(value)} role="text">
      <motion.span aria-hidden="true">{text}</motion.span>
    </span>
  );
}
