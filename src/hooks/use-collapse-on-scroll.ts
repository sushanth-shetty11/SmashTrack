"use client";

import { useEffect } from "react";

/**
 * While `active`, calls `onCollapse` once the page has been scrolled down by `distance` px from where it was
 * when `active` became true. Lets an expanded panel fold itself away as the reader moves on.
 */
export function useCollapseOnScroll(active: boolean, onCollapse: () => void, distance = 48) {
  useEffect(() => {
    if (!active) return;
    const startY = window.scrollY;
    const onScroll = () => {
      if (window.scrollY - startY > distance) onCollapse();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [active, distance, onCollapse]);
}
