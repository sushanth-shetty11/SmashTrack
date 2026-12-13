"use client";

import { useSyncExternalStore } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type InstallWindow = Window & { __installPrompt?: BeforeInstallPromptEvent | null };

/**
 * The browser fires `beforeinstallprompt` once, soon after load, so a small script in the page head (layout.tsx)
 * catches it and stores it on `window`. This hook reads it from there, which means it still works when the event
 * fired long before the screen that offers the Install button was opened.
 */
export const INSTALLABLE_EVENT = "smashtrack:installable";

const noopSubscribe = () => () => {};

function subscribeInstall(callback: () => void) {
  const media = window.matchMedia("(display-mode: standalone)");
  window.addEventListener(INSTALLABLE_EVENT, callback);
  window.addEventListener("appinstalled", callback);
  media.addEventListener("change", callback);
  return () => {
    window.removeEventListener(INSTALLABLE_EVENT, callback);
    window.removeEventListener("appinstalled", callback);
    media.removeEventListener("change", callback);
  };
}

function getPrompt(): BeforeInstallPromptEvent | null {
  return (window as InstallWindow).__installPrompt ?? null;
}

function getStandaloneSnapshot() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches
    || Boolean((window.navigator as { standalone?: boolean }).standalone)
  );
}

function getIosSnapshot() {
  if (typeof window === "undefined") return false;
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
}

export function usePwaInstall() {
  const prompt = useSyncExternalStore(subscribeInstall, getPrompt, () => null);
  const isStandalone = useSyncExternalStore(subscribeInstall, getStandaloneSnapshot, () => false);
  const isIos = useSyncExternalStore(noopSubscribe, getIosSnapshot, () => false);

  async function triggerInstall() {
    const event = getPrompt();
    if (!event) return false;
    await event.prompt();
    const choice = await event.userChoice;
    // A prompt can only be used once; the browser fires a new event if the person dismissed it.
    (window as InstallWindow).__installPrompt = null;
    window.dispatchEvent(new Event(INSTALLABLE_EVENT));
    return choice.outcome === "accepted";
  }

  return {
    canPromptInstall: prompt !== null && !isStandalone,
    isStandalone,
    isIos,
    triggerInstall,
  };
}
