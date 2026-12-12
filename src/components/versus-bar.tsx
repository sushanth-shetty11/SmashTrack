"use client";

import { motion } from "motion/react";
import { easeOut } from "@/lib/motion";

/** Tug-of-war bar: each side's share of wins, with names and counts as text. */
export default function VersusBar({
  nameA,
  nameB,
  winsA,
  winsB,
}: {
  nameA: string;
  nameB: string;
  winsA: number;
  winsB: number;
}) {
  const total = winsA + winsB;
  const shareA = total === 0 ? 0.5 : winsA / total;
  return (
    <div className="versus-bar">
      <div className="versus-labels">
        <strong>{nameA} <em>{winsA}</em></strong>
        <strong><em>{winsB}</em> {nameB}</strong>
      </div>
      <div aria-hidden="true" className="versus-track">
        <motion.span
          className="versus-fill-a"
          initial={{ width: "50%" }}
          transition={{ duration: 0.6, ease: easeOut }}
          viewport={{ once: true }}
          whileInView={{ width: `${shareA * 100}%` }}
        />
        <span className="versus-fill-b" />
      </div>
    </div>
  );
}
