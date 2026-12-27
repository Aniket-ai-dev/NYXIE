function stripPlaceholder(value: string | undefined, placeholders: string[]): string {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return "";
  if (placeholders.some((p) => trimmed.includes(p))) return "";
  return trimmed;
}

export function getPublicEnv() {
  const firebaseApiKey = stripPlaceholder(
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    ["your-firebase-api-key"]
  );
  const firebaseAuthDomain = stripPlaceholder(
    process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    ["your-project-id"]
  );
  const firebaseProjectId = stripPlaceholder(
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    ["your-project-id"]
  );
  const firebaseStorageBucket = stripPlaceholder(
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    ["your-project-id"]
  );
  const firebaseMessagingSenderId = stripPlaceholder(
    process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    ["your-sender-id"]
  );
  const firebaseAppId = stripPlaceholder(
    process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
    ["your-app-id"]
  );
  const firebaseMeasurementId = stripPlaceholder(
    process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
    ["G-XXXXXXXXXX"]
  );

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ?? "http://localhost:3000";
  const vapidPublicKey =
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? "";

  return {
    firebaseApiKey,
    firebaseAuthDomain,
    firebaseProjectId,
    firebaseStorageBucket,
    firebaseMessagingSenderId,
    firebaseAppId,
    firebaseMeasurementId,
    appUrl,
    vapidPublicKey,
  };
}

export function getServerEnv() {
  if (typeof window !== "undefined") {
    throw new Error("getServerEnv() must only be called on the server.");
  }

  const firebaseProjectId =
    stripPlaceholder(process.env.FIREBASE_PROJECT_ID, ["your-project-id"]) ||
    getPublicEnv().firebaseProjectId;
  const firebaseClientEmail = stripPlaceholder(
    process.env.FIREBASE_CLIENT_EMAIL,
    ["your-service-account", "your-project-id", "firebase-adminsdk-xxxxx"]
  );
  const firebasePrivateKey = stripPlaceholder(
    process.env.FIREBASE_PRIVATE_KEY,
    ["YOUR_PRIVATE_KEY"]
  ).replace(/\\n/g, "\n");
  const firebaseStorageBucket =
    stripPlaceholder(process.env.FIREBASE_STORAGE_BUCKET, ["your-project-id"]) ||
    getPublicEnv().firebaseStorageBucket;

  return {
    ...getPublicEnv(),
    firebaseProjectId,
    firebaseClientEmail,
    firebasePrivateKey,
    firebaseStorageBucket,
    encryptionKey: process.env.ENCRYPTION_KEY?.trim() ?? "",
    vapidPrivateKey: process.env.VAPID_PRIVATE_KEY?.trim() ?? "",
    vapidSubject:
      process.env.VAPID_SUBJECT?.trim() ?? "mailto:admin@example.com",
    cronSecret: process.env.CRON_SECRET?.trim() ?? "",
  };
}

export function isFirebaseConfigured(): boolean {
  if (
    process.env.E2E_LOCAL_HARNESS === "1" ||
    process.env.VITEST === "true"
  ) {
    return false;
  }
  const pub = getPublicEnv();
  if (typeof window !== "undefined") {
    return Boolean(pub.firebaseApiKey && pub.firebaseProjectId);
  }
  const srv = getServerEnv();
  return Boolean(
    pub.firebaseApiKey &&
      srv.firebaseProjectId &&
      srv.firebaseClientEmail &&
      srv.firebasePrivateKey
  );
}

export function isLocalHarnessAllowed(): boolean {
  if (isFirebaseConfigured()) return false;
  return (
    process.env.NODE_ENV !== "production" ||
    process.env.E2E_LOCAL_HARNESS === "1" ||
    process.env.VITEST === "true"
  );
}
