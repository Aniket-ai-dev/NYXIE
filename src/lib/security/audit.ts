import crypto from "node:crypto";
import { isFirebaseConfigured, isLocalHarnessAllowed } from "@/lib/env";
import { getAdminDb } from "@/lib/firebase/admin";
import { userCollection } from "@/lib/firebase/firestore";
import { sanitizeLogValue } from "@/lib/security/sanitize";
import {
  loadHarnessState,
  saveHarnessState,
} from "@/services/database/harness";

export interface AuditEventInput {
  userId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}

export function hashIdentifier(value: string): string {
  return crypto
    .createHash("sha256")
    .update(value.trim().toLowerCase())
    .digest("hex")
    .slice(0, 16);
}

/**
 * Privacy-safe structured security event logging (FIX-023).
 * Never emits raw emails, passwords, session cookies, API keys, or stack traces.
 * All dynamic fields are sanitized against newline/log injection.
 */
export function recordSecurityEvent(
  eventType:
    | "auth.login_failed"
    | "auth.signup_rejected"
    | "auth.session_invalid"
    | "auth.session_token_rejected"
    | "auth.logout"
    | "csrf.blocked"
    | "rate_limit.exceeded"
    | "rate_limit.unavailable"
    | "cron.unauthorized",
  details: {
    email?: string;
    ip?: string;
    userId?: string;
    path?: string;
    method?: string;
    key?: string;
    reason?: string;
  }
): void {
  const payload: Record<string, string> = {
    event: eventType,
    ts: new Date().toISOString(),
  };
  if (details.email) payload.emailHash = hashIdentifier(details.email);
  if (details.ip) payload.ipHash = hashIdentifier(details.ip);
  if (details.userId) payload.userHash = hashIdentifier(details.userId);
  if (details.path) payload.path = sanitizeLogValue(details.path, 100);
  if (details.method) payload.method = sanitizeLogValue(details.method, 12);
  if (details.key) payload.key = sanitizeLogValue(details.key, 60);
  if (details.reason) payload.reason = sanitizeLogValue(details.reason, 60);

  console.warn("[security]", JSON.stringify(payload));
}

export async function recordAuditLog(event: AuditEventInput): Promise<void> {
  const now = new Date().toISOString();

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return;
    const ref = userCollection(db, event.userId, "audit_logs").doc();
    await ref.set({
      id: ref.id,
      user_id: event.userId,
      action: event.action,
      entity_type: event.entityType,
      entity_id: event.entityId ?? null,
      metadata: event.metadata ?? {},
      ip_hash: null,
      created_at: now,
    });
    return;
  }

  if (!isLocalHarnessAllowed()) return;
  const state = loadHarnessState();
  state.audit_logs.unshift({
    id: crypto.randomUUID(),
    user_id: event.userId,
    action: event.action,
    entity_type: event.entityType,
    entity_id: event.entityId ?? null,
    metadata: event.metadata ?? {},
    ip_hash: null,
    created_at: now,
  });
  if (state.audit_logs.length > 500) {
    state.audit_logs = state.audit_logs.slice(0, 500);
  }
  saveHarnessState(state);
}
