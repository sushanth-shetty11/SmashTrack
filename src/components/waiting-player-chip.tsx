"use client";

import { useChipQuickMenu } from "@/components/chip-quick-menu";

/** A player waiting to be placed on court. Tap adds them; long-press opens shortcuts. */
export default function WaitingPlayerChip({
  name,
  played,
  restedLast,
  onLiveCourt,
  canManage,
  teamLabelA,
  teamLabelB,
  onAdd,
  onAddToSide,
  onSitOut,
  onViewStats,
}: {
  name: string;
  played: number;
  restedLast: boolean;
  onLiveCourt: boolean;
  canManage: boolean;
  teamLabelA: string;
  teamLabelB: string;
  onAdd: () => void;
  onAddToSide: (side: "A" | "B") => void;
  onSitOut: () => void;
  onViewStats?: () => void;
}) {
  const { bind, menu } = useChipQuickMenu([
    ...(canManage ? [
      { label: `Add to ${teamLabelA}`, onSelect: () => onAddToSide("A") },
      { label: `Add to ${teamLabelB}`, onSelect: () => onAddToSide("B") },
      { label: "Sit out", onSelect: onSitOut },
    ] : []),
    ...(onViewStats ? [{ label: "View stats", onSelect: onViewStats }] : []),
  ]);

  return (
    <>
      <button
        className={`waiting-player-chip compact${onLiveCourt ? " is-busy" : ""}`}
        disabled={onLiveCourt}
        onClick={onAdd}
        type="button"
        {...(onLiveCourt ? {} : bind)}
      >
        <span className="pool-name">{name}</span>
        <small>{onLiveCourt ? "On court now" : `${played} played${restedLast ? " · rested" : ""}`}</small>
      </button>
      {!onLiveCourt && menu}
    </>
  );
}
