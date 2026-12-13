"use client";

import { useEffect } from "react";
import { haptic } from "@/lib/haptics";

const TAPPABLE = "button, a[href], summary, [role='button'], [role='tab'], [role='switch'], [role='menuitem'], input[type='checkbox'], input[type='radio'], select, label[for]";

/**
 * One listener gives every tappable control a light haptic tick, so no screen has to remember to ask for it.
 * Controls that play a stronger pattern themselves (winner, paid, errors) opt out with `data-haptic="off"`.
 */
export default function HapticsProvider() {
  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (!event.isTrusted) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const control = target.closest<HTMLElement>(TAPPABLE);
      if (!control || control.closest("[data-haptic='off']")) return;
      if (control.matches(":disabled, [aria-disabled='true']")) return;
      haptic("tap");
    }
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return null;
}
