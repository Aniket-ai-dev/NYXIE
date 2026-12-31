function stripOuterQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function stripPlaceholder(value: string | undefined, placeholders: string[]): string {
  const trimmed = stripOuterQuotes(value ?? "");
  if (!trimmed) return "";
  if (placeholders.some((p) => trimmed.includes(p))) return "";
  return trimmed;
}

function normalizePrivateKey(value: string | undefined): string {
  const cleaned = stripPlaceholder(value, ["YOUR_PRIVATE_KEY"]);
  if (!cleaned) return "";
  return cleaned
    .replace(/\\\\n/g, "\n")
    .replace(/\\n/g, "\n")
    .replace(/\r\n/g, "\n");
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
    stripOuterQuotes(process.env.NEXT_PUBLIC_APP_URL ?? "") ||
    "http://localhost:3000";
  const vapidPublicKey = stripOuterQuotes(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? ""
  );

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
  const firebasePrivateKey = normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY);
  const firebaseStorageBucket =
    stripPlaceholder(process.env.FIREBASE_STORAGE_BUCKET, ["your-project-id"]) ||
    getPublicEnv().firebaseStorageBucket;

  // Read VAPID public key dynamically on server so runtime env updates are not
  // shadowed by Next.js build-time inlining of NEXT_PUBLIC_* member lookups.
  const runtimeVapidPublicKeyKey = "NEXT_PUBLIC_VAPID_PUBLIC_KEY";
  const runtimeVapidPublicKey = stripOuterQuotes(
    process.env[runtimeVapidPublicKeyKey] ?? getPublicEnv().vapidPublicKey
  );

  return {
    ...getPublicEnv(),
    vapidPublicKey: runtimeVapidPublicKey,
    firebaseProjectId,
    firebaseClientEmail,
    firebasePrivateKey,
    firebaseStorageBucket,
    encryptionKey: stripOuterQuotes(process.env.ENCRYPTION_KEY ?? ""),
    vapidPrivateKey: stripOuterQuotes(process.env.VAPID_PRIVATE_KEY ?? ""),
    vapidSubject:
      stripOuterQuotes(process.env.VAPID_SUBJECT ?? "") ||
      "mailto:admin@example.com",
    cronSecret: stripOuterQuotes(process.env.CRON_SECRET ?? ""),
  };
}

export function isFirebaseConfigured(): boolean {
  if (
    process.env.VITEST === "true" ||
    (process.env.E2E_LOCAL_HARNESS === "1" &&
      process.env.VERCEL_ENV !== "production")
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
  // Never permit local harness mode in deployed production environments (FIX-020).
  if (process.env.VERCEL_ENV === "production") return false;
  if (isFirebaseConfigured()) return false;
  return (
    process.env.NODE_ENV !== "production" ||
    process.env.E2E_LOCAL_HARNESS === "1" ||
    process.env.VITEST === "true"
  );
}
