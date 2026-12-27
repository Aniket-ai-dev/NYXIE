import { getPublicEnv } from "@/lib/env";

const IDENTITY_TOOLKIT_BASE =
  "https://identitytoolkit.googleapis.com/v1/accounts";

interface IdentityToolkitResponse {
  idToken?: string;
  localId?: string;
  email?: string;
  refreshToken?: string;
  error?: { message?: string };
}

function mapFirebaseAuthError(code?: string): string {
  switch (code) {
    case "EMAIL_EXISTS":
      return "An account with this email already exists.";
    case "EMAIL_NOT_FOUND":
    case "INVALID_PASSWORD":
    case "INVALID_LOGIN_CREDENTIALS":
      return "Invalid email or password.";
    case "USER_DISABLED":
      return "This account has been disabled.";
    case "WEAK_PASSWORD":
      return "Password should be at least 6 characters.";
    case "TOO_MANY_ATTEMPTS_TRY_LATER":
      return "Too many attempts. Please try again later.";
    default:
      return code ? `Authentication failed (${code}).` : "Authentication failed.";
  }
}

export async function firebaseSignUpWithEmail(
  email: string,
  password: string
): Promise<{ idToken: string; uid: string; email: string }> {
  const { firebaseApiKey } = getPublicEnv();
  const res = await fetch(
    `${IDENTITY_TOOLKIT_BASE}:signUp?key=${encodeURIComponent(firebaseApiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    }
  );
  const data = (await res.json()) as IdentityToolkitResponse;
  if (!res.ok || !data.idToken || !data.localId) {
    throw new Error(mapFirebaseAuthError(data.error?.message));
  }
  return {
    idToken: data.idToken,
    uid: data.localId,
    email: data.email ?? email,
  };
}

export async function firebaseSignInWithEmail(
  email: string,
  password: string
): Promise<{ idToken: string; uid: string; email: string }> {
  const { firebaseApiKey } = getPublicEnv();
  const res = await fetch(
    `${IDENTITY_TOOLKIT_BASE}:signInWithPassword?key=${encodeURIComponent(firebaseApiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    }
  );
  const data = (await res.json()) as IdentityToolkitResponse;
  if (!res.ok || !data.idToken || !data.localId) {
    throw new Error(mapFirebaseAuthError(data.error?.message));
  }
  return {
    idToken: data.idToken,
    uid: data.localId,
    email: data.email ?? email,
  };
}

export async function firebaseSendPasswordResetEmail(
  email: string
): Promise<void> {
  const { firebaseApiKey, appUrl } = getPublicEnv();
  await fetch(
    `${IDENTITY_TOOLKIT_BASE}:sendOobCode?key=${encodeURIComponent(firebaseApiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestType: "PASSWORD_RESET",
        email,
        continueUrl: `${appUrl}/login`,
      }),
    }
  );
}

export async function firebaseSendEmailVerification(
  idToken: string
): Promise<void> {
  const { firebaseApiKey, appUrl } = getPublicEnv();
  await fetch(
    `${IDENTITY_TOOLKIT_BASE}:sendOobCode?key=${encodeURIComponent(firebaseApiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestType: "VERIFY_EMAIL",
        idToken,
        continueUrl: `${appUrl}/dashboard`,
      }),
    }
  );
}
