"use client";

import { Activity } from "lucide-react";

export type Section = "dashboard" | "players" | "sessions" | "matches" | "leaderboard" | "settlement" | "settings";

export function Brand({ onClick }: { onClick: () => void }) {
  return (
    <button className="brand brand-button" onClick={onClick} type="button">
      <span className="brand-mark"><Activity size={18} strokeWidth={2.2} /></span>
      <span className="brand-copy">
        <strong>SmashTrack</strong>
        <span>the court, accounted for</span>
      </span>
    </button>
  );
}

export function Stat({ label, value, detail }: { label: string; value: string | number; detail: string }) {
  return (
    <div className="stat-item">
      <span className="stat-label">{label}</span>
      <div className="stat-value">{value}</div>
      <span className="stat-detail">{detail}</span>
    </div>
  );
}
