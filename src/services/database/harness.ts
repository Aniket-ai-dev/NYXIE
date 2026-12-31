import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { APP_CONFIG } from "@/lib/config";
import type {
  AuditLogRow,
  ProfileRow,
  UserPreferencesRow,
  UserSettingsRow,
} from "@/types/database";

export interface HarnessUserRecord {
  id: string;
  email: string;
  passwordHash: string;
  passwordSalt: string;
  emailVerified: boolean;
  createdAt: string;
}

export interface HarnessState {
  users: HarnessUserRecord[];
  profiles: ProfileRow[];
  user_preferences: UserPreferencesRow[];
  user_settings: UserSettingsRow[];
  audit_logs: AuditLogRow[];
  revoked_session_jtis?: string[];
  // Domain collections expanded across Stages 2-7
  collections: Record<string, Array<Record<string, unknown>>>;
}

const DEFAULT_STATE = (): HarnessState => ({
  users: [],
  profiles: [],
  user_preferences: [],
  user_settings: [],
  audit_logs: [],
  revoked_session_jtis: [],
  collections: {},
});

declare global {
  var __lifeosHarnessState: HarnessState | undefined;
}

function getStorageFilePath(): string {
  const baseDir =
    process.env.VERCEL === "1"
      ? os.tmpdir()
      : path.join(process.cwd(), ".tmp");
  return path.join(baseDir, "lifeos-harness.json");
}

function shouldPersistToDisk(): boolean {
  return process.env.VITEST !== "true";
}

export function loadHarnessState(): HarnessState {
  if (shouldPersistToDisk()) {
    const filePath = getStorageFilePath();
    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, "utf8");
        const parsed = JSON.parse(raw) as HarnessState;
        globalThis.__lifeosHarnessState = parsed;
        return parsed;
      }
    } catch {
      // Fallback to fresh in-memory state if unreadable
    }
  }

  if (!globalThis.__lifeosHarnessState) {
    globalThis.__lifeosHarnessState = DEFAULT_STATE();
  }
  return globalThis.__lifeosHarnessState;
}

export function saveHarnessState(state: HarnessState): void {
  globalThis.__lifeosHarnessState = state;
  if (shouldPersistToDisk()) {
    const filePath = getStorageFilePath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(state, null, 2), "utf8");
  }
}

export function resetHarnessState(): void {
  const empty = DEFAULT_STATE();
  globalThis.__lifeosHarnessState = empty;
  if (shouldPersistToDisk()) {
    const filePath = getStorageFilePath();
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  }
}

export function hashPassword(password: string, salt?: string) {
  const usedSalt = salt ?? crypto.randomBytes(16).toString("hex");
  const hash = crypto
    .scryptSync(password, usedSalt, 64)
    .toString("hex");
  return { hash, salt: usedSalt };
}

export function verifyPassword(
  password: string,
  expectedHash: string,
  salt: string
): boolean {
  const { hash } = hashPassword(password, salt);
  return crypto.timingSafeEqual(
    Buffer.from(hash, "hex"),
    Buffer.from(expectedHash, "hex")
  );
}

function getSessionSecret(): string {
  const configured =
    process.env.HARNESS_SESSION_SECRET?.trim() ||
    process.env.ENCRYPTION_KEY?.trim() ||
    "";
  if (configured.length >= 32) {
    return configured;
  }
  if (process.env.VITEST === "true") {
    return "vitest-only-ephemeral-signing-secret-do-not-use-outside-tests";
  }
  throw new Error(
    "Local harness requires HARNESS_SESSION_SECRET or ENCRYPTION_KEY (>= 32 chars)."
  );
}

export function signHarnessSessionToken(userId: string): string {
  const exp = Date.now() + 7 * 24 * 60 * 60 * 1000;
  const jti = crypto.randomUUID();
  const payload = Buffer.from(
    JSON.stringify({ sub: userId, exp, jti })
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function decodeHarnessSessionPayload(
  token: string
): { sub: string; exp: number; jti?: string } | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  let secret: string;
  try {
    secret = getSessionSecret();
  } catch {
    return null;
  }
  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as { sub: string; exp: number; jti?: string };
    if (Date.now() > parsed.exp) return null;
    if (parsed.jti) {
      const state = loadHarnessState();
      if (state.revoked_session_jtis?.includes(parsed.jti)) {
        return null;
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

export function verifyHarnessSessionToken(token: string): string | null {
  return decodeHarnessSessionPayload(token)?.sub ?? null;
}

export function revokeHarnessSessionToken(token: string): void {
  const decoded = decodeHarnessSessionPayload(token);
  if (!decoded?.jti) return;
  const state = loadHarnessState();
  const next = new Set(state.revoked_session_jtis ?? []);
  next.add(decoded.jti);
  // Bound revocation list size cleanly
  const arr = Array.from(next);
  state.revoked_session_jtis = arr.length > 5000 ? arr.slice(-5000) : arr;
  saveHarnessState(state);
}

/**
 * Performs an atomic multi-collection mutation inside the local harness,
 * ensuring consistency across wallets, transactions, shopping lists, items,
 * and price history (FIX-006 / FIX-008).
 */
export function mutateHarnessState<R>(
  mutator: (state: HarnessState) => R
): R {
  const state = loadHarnessState();
  const result = mutator(state);
  saveHarnessState(state);
  return result;
}

export function ensureHarnessUserIdentity(
  state: HarnessState,
  userId: string,
  displayName: string
): void {
  const now = new Date().toISOString();
  if (!state.profiles.some((p) => p.user_id === userId)) {
    state.profiles.push({
      id: crypto.randomUUID(),
      user_id: userId,
      display_name: displayName,
      avatar_url: null,
      onboarding_completed: false,
      created_at: now,
      updated_at: now,
    });
  }
  if (!state.user_preferences.some((p) => p.user_id === userId)) {
    state.user_preferences.push({
      id: crypto.randomUUID(),
      user_id: userId,
      currency: APP_CONFIG.defaultCurrency,
      timezone: APP_CONFIG.defaultTimezone,
      wake_time_local: "06:30",
      sleep_time_local: "22:30",
      monthly_budget_target_minor: 0,
      enabled_modules: { ...APP_CONFIG.defaultEnabledModules },
      created_at: now,
      updated_at: now,
    });
  }
  if (!state.user_settings.some((s) => s.user_id === userId)) {
    state.user_settings.push({
      id: crypto.randomUUID(),
      user_id: userId,
      theme_mode: "light",
      compact_mode: false,
      date_format: "dd MMM yyyy",
      week_starts_on: 1,
      welcome_tour_completed: false,
      created_at: now,
      updated_at: now,
    });
  }
}

export function getHarnessCollection<T extends { user_id: string; id: string }>(
  table: string,
  userId: string
): T[] {
  const state = loadHarnessState();
  const rows = (state.collections[table] ?? []) as T[];
  return rows.filter((row) => row.user_id === userId);
}

export function mutateHarnessCollection<
  T extends { user_id: string; id: string; idempotency_key?: string | null },
>(
  table: string,
  userId: string,
  mutator: (allRows: T[], userRows: T[]) => { nextRows: T[]; result: unknown }
) {
  const state = loadHarnessState();
  const existing = (state.collections[table] ?? []) as T[];
  const userRows = existing.filter((row) => row.user_id === userId);
  const { nextRows, result } = mutator(existing, userRows);
  state.collections[table] = nextRows as Array<Record<string, unknown>>;
  saveHarnessState(state);
  return result;
}
