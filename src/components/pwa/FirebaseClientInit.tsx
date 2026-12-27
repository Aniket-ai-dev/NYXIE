"use client";

import { useEffect } from "react";
import {
  getFirebaseClientAnalytics,
  getFirebaseClientApp,
} from "@/lib/firebase/client";

/**
 * Lazily initializes the Firebase Web SDK & Analytics only in browser sessions
 * when the backend reports active Firebase mode (skipping local-harness/E2E runs).
 */
export function FirebaseClientInit() {
  useEffect(() => {
    let active = true;
    if (typeof window === "undefined" || !navigator.onLine) return;

    fetch("/api/health", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { mode?: string } | null) => {
        if (!active || data?.mode !== "firebase") return;
        getFirebaseClientApp();
        void getFirebaseClientAnalytics();
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, []);

  return null;
}
