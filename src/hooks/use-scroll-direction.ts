"use client";

import { useEffect, useState } from "react";

/**
 * True while the user is scrolling down past `threshold` px from the top; false when scrolling up or near
 * the top. Used to shrink floating buttons out of the way of content.
 */
export function useScrolledDown(threshold = 80): boolean {
  const [scrolledDown, setScrolledDown] = useState(false);

  useEffect(() => {
    let lastY = window.scrollY;
    let frame = 0;

    const update = () => {
      frame = 0;
      const y = window.scrollY;
      const delta = y - lastY;
      if (y < threshold) {
        setScrolledDown(false);
      } else if (Math.abs(delta) > 6) {
        setScrolledDown(delta > 0);
      }
      if (Math.abs(delta) > 6 || y < threshold) lastY = y;
    };

    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [threshold]);

  return scrolledDown;
}
