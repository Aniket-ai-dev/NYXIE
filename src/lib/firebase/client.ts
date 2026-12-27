"use client";

import { getAnalytics, isSupported, type Analytics } from "firebase/analytics";
import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";
import { getPublicEnv, isFirebaseConfigured } from "@/lib/env";

let clientApp: FirebaseApp | null = null;
let clientAnalyticsPromise: Promise<Analytics | null> | null = null;

export function getFirebaseClientApp(): FirebaseApp | null {
  if (!isFirebaseConfigured()) return null;
  if (clientApp) return clientApp;
  const existing = getApps()[0];
  if (existing) {
    clientApp = existing;
    return existing;
  }
  const env = getPublicEnv();
  clientApp = initializeApp({
    apiKey: env.firebaseApiKey,
    authDomain: env.firebaseAuthDomain,
    projectId: env.firebaseProjectId,
    storageBucket: env.firebaseStorageBucket || undefined,
    messagingSenderId: env.firebaseMessagingSenderId || undefined,
    appId: env.firebaseAppId || undefined,
    measurementId: env.firebaseMeasurementId || undefined,
  });
  return clientApp;
}

export function getFirebaseClientAuth(): Auth | null {
  const app = getFirebaseClientApp();
  return app ? getAuth(app) : null;
}

export function getFirebaseClientDb(): Firestore | null {
  const app = getFirebaseClientApp();
  return app ? getFirestore(app) : null;
}

export function getFirebaseClientAnalytics(): Promise<Analytics | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  const env = getPublicEnv();
  const app = getFirebaseClientApp();
  if (!app || !env.firebaseMeasurementId) return Promise.resolve(null);

  if (!clientAnalyticsPromise) {
    clientAnalyticsPromise = isSupported()
      .then((supported) => (supported ? getAnalytics(app) : null))
      .catch(() => null);
  }
  return clientAnalyticsPromise;
}
