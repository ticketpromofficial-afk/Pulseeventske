"use client";

import { useEffect } from "react";

/**
 * Registers the TicketProm service worker for gate scanning support.
 */
export default function ServiceWorkerRegistration() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then((reg) => {
        reg.onupdatefound = () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.onstatechange = () => {
            if (
              installing.state === "activated" &&
              navigator.serviceWorker.controller
            ) {
              console.info("[TicketProm SW] Updated and active.");
            }
          };
        };
      })
      .catch((err) => {
        console.warn("[TicketProm SW] Registration failed:", err);
      });
  }, []);

  return null;
}
