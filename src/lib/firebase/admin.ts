import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getStorage, type Storage } from "firebase-admin/storage";
import { getServerEnv, isFirebaseConfigured } from "@/lib/env";

let cachedApp: App | null = null;
let cachedDb: Firestore | null = null;

function getFirebaseAdminApp(): App | null {
  if (!isFirebaseConfigured()) {
    return null;
  }
  if (cachedApp) {
    return cachedApp;
  }
  const existing = getApps()[0];
  if (existing) {
    cachedApp = existing;
    return existing;
  }

  const {
    firebaseProjectId,
    firebaseClientEmail,
    firebasePrivateKey,
    firebaseStorageBucket,
  } = getServerEnv();

  try {
    cachedApp = initializeApp({
      credential: cert({
        projectId: firebaseProjectId,
        clientEmail: firebaseClientEmail,
        privateKey: firebasePrivateKey,
      }),
      ...(firebaseStorageBucket ? { storageBucket: firebaseStorageBucket } : {}),
    });
    return cachedApp;
  } catch (error) {
    console.error(
      "[firebase-admin] Initialization failed:",
      error instanceof Error ? error.message : String(error)
    );
    return null;
  }
}

export function getAdminAuth(): Auth | null {
  const app = getFirebaseAdminApp();
  return app ? getAuth(app) : null;
}

export function getAdminDb(): Firestore | null {
  const app = getFirebaseAdminApp();
  if (!app) return null;
  if (!cachedDb) {
    cachedDb = getFirestore(app);
    try {
      cachedDb.settings({ ignoreUndefinedProperties: true });
    } catch {
      // settings() can only be called once on the Firestore instance
    }
  }
  return cachedDb;
}

export function getAdminStorage(): Storage | null {
  const app = getFirebaseAdminApp();
  return app ? getStorage(app) : null;
}
