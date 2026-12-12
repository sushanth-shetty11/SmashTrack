"use client";

import { useEffect, useRef } from "react";
import { haptic } from "@/lib/haptics";

const COLORS = ["#f4c430", "#2fa36b", "#3b82f6", "#e5533d", "#a855f7", "#14b8a6"];
const COUNT = 140;
const DURATION_MS = 2600;

type Piece = { x: number; y: number; vx: number; vy: number; size: number; spin: number; angle: number; color: string };

/** A short confetti burst from the top of the screen each time `burst` changes to a new non-zero value. */
export default function Confetti({ burst }: { burst: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!burst || !canvas) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);

    const pieces: Piece[] = Array.from({ length: COUNT }, (_, index) => ({
      x: width * (0.2 + Math.random() * 0.6),
      y: -20 - Math.random() * height * 0.25,
      vx: (Math.random() - 0.5) * 5,
      vy: 2 + Math.random() * 4,
      size: 6 + Math.random() * 6,
      spin: (Math.random() - 0.5) * 0.3,
      angle: Math.random() * Math.PI,
      color: COLORS[index % COLORS.length],
    }));

    haptic("win");
    const start = performance.now();
    let frame = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      context.clearRect(0, 0, width, height);
      const fade = Math.max(0, Math.min(1, (DURATION_MS - elapsed) / 600));
      for (const piece of pieces) {
        piece.vy += 0.06;
        piece.vx *= 0.995;
        piece.x += piece.vx;
        piece.y += piece.vy;
        piece.angle += piece.spin;
        context.save();
        context.globalAlpha = fade;
        context.translate(piece.x, piece.y);
        context.rotate(piece.angle);
        context.fillStyle = piece.color;
        context.fillRect(-piece.size / 2, -piece.size / 4, piece.size, piece.size / 2);
        context.restore();
      }
      if (elapsed < DURATION_MS) frame = requestAnimationFrame(tick);
      else context.clearRect(0, 0, width, height);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      context.clearRect(0, 0, width, height);
    };
  }, [burst]);

  return <canvas aria-hidden="true" className="confetti-canvas" ref={canvasRef} />;
}
