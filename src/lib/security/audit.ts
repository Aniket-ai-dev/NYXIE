import crypto from "node:crypto";
import { isFirebaseConfigured, isLocalHarnessAllowed } from "@/lib/env";
import { getAdminDb } from "@/lib/firebase/admin";
import { userCollection } from "@/lib/firebase/firestore";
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
