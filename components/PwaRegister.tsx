"use client";

import { useEffect } from "react";

/** Registers the service worker so Chrome offers to install StatPulse as an app. */
export function PwaRegister() {
  useEffect(() => {
    // Safari can restore an old server-rendered page from the back/forward
    // cache when returning from a match detail. Force a fresh server response.
    const refreshRestoredPage = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", refreshRestoredPage);

    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) {
      return () => window.removeEventListener("pageshow", refreshRestoredPage);
    }
    const register = () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
    return () => window.removeEventListener("pageshow", refreshRestoredPage);
  }, []);
  return null;
}
