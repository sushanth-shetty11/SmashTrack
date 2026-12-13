"use client";

import { useEffect } from "react";
import { preloadMemes } from "@/lib/memes";

/** Mounted once in the layout: downloads the meme files in the background after the app is usable. */
export default function MemePreloader() {
  useEffect(() => {
    preloadMemes();
  }, []);
  return null;
}
