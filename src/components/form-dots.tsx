"use client";

import { motion } from "motion/react";

/** Last results as dots (oldest to newest) that pop in one after another. Letters keep colour from being the only cue. */
export default function FormDots({ form, label = "Recent form" }: { form: Array<"W" | "L">; label?: string }) {
  if (form.length === 0) return null;
  return (
    <span aria-label={`${label}: ${form.join(", ")}`} className="form-dots" role="img">
      {form.map((result, index) => (
        <motion.span
          animate={{ opacity: 1, scale: 1 }}
          className={`form-dot ${result === "W" ? "is-win" : "is-loss"}`}
          initial={{ opacity: 0, scale: 0.4 }}
          key={index}
          transition={{ type: "spring", stiffness: 520, damping: 20, delay: 0.05 * index }}
        >
          {result}
        </motion.span>
      ))}
    </span>
  );
}
