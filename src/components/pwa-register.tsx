"use client";

import { useEffect } from "react";

/**
 * SmashTrack has no offline mode, so it ships no service worker. Earlier builds registered one; this removes
 * it (and its caches) from browsers that still have it, so nobody is served stale files.
 */
export default function PwaRegister() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => Promise.all(registrations.map((registration) => registration.unregister())))
      .then(() => ("caches" in window ? caches.keys() : []))
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("smashtrack-")).map((key) => caches.delete(key))))
      .catch(() => {
        // Nothing to clean up, or the browser does not allow it here.
      });
  }, []);

  return null;
}
