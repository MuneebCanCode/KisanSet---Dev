"use client";

import { useEffect } from "react";

/**
 * Registers the service worker on mount.
 * Handles registration errors gracefully with console warnings.
 */
export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }

    navigator.serviceWorker
      .register("/sw.js")
      .then((registration) => {
        console.log("SW registered:", registration.scope);
      })
      .catch((error) => {
        console.warn("SW registration failed:", error);
      });
  }, []);

  return null;
}
