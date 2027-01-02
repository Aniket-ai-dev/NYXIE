import crypto from "node:crypto";
import { decryptSecret, encryptSecret } from "@/lib/crypto/encryption";
import { isFirebaseConfigured, isLocalHarnessAllowed } from "@/lib/env";
import { getAdminDb } from "@/lib/firebase/admin";
import { userCollection } from "@/lib/firebase/firestore";
import { AppHttpError, sanitizePlainText } from "@/lib/security/sanitize";
import {
  getHarnessCollection,
  mutateHarnessCollection,
} from "@/services/database/harness";
import type {
  FutureLetterRow,
  JoyCategory,
  JoyItemRow,
  SafeFutureLetterDTO,
  TravelItemRow,
} from "./types";

// Joy List ("27 Things I Want to Experience")
export async function listJoyItems(userId: string): Promise<JoyItemRow[]> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return [];
    const snap = await userCollection(db, userId, "joy_items")
      .orderBy("created_at", "desc")
      .get();
    return snap.docs.map((d) => d.data() as JoyItemRow);
  }
  if (!isLocalHarnessAllowed()) return [];
  return getHarnessCollection<JoyItemRow>("joy_items", userId).sort((a, b) =>
    b.created_at.localeCompare(a.created_at)
  );
}

export async function createJoyItem(
  userId: string,
  input: { title: string; category: JoyCategory; notes: string }
): Promise<JoyItemRow> {
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const row: JoyItemRow = {
    id,
    user_id: userId,
    title: sanitizePlainText(input.title, 160),
    category: input.category,
    notes: sanitizePlainText(input.notes, 500),
    completed: false,
    completed_at: null,
    created_at: now,
    updated_at: now,
  };
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    await userCollection(db, userId, "joy_items").doc(id).set(row);
    return row;
  }
  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  return mutateHarnessCollection<JoyItemRow>("joy_items", userId, (rows) => ({
    nextRows: [...rows, row],
    result: row,
  })) as JoyItemRow;
}

export async function toggleJoyItem(
  userId: string,
  id: string,
  completed: boolean
): Promise<JoyItemRow> {
  const now = new Date().toISOString();
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const ref = userCollection(db, userId, "joy_items").doc(id);
    const snap = await ref.get();
    if (!snap.exists) throw new AppHttpError("Item not found.", 404, "NOT_FOUND");
    const next: JoyItemRow = {
      ...(snap.data() as JoyItemRow),
      completed,
      completed_at: completed ? now : null,
      updated_at: now,
    };
    await ref.set(next);
    return next;
  }
  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const updated = mutateHarnessCollection<JoyItemRow>("joy_items", userId, (rows) => {
    let found: JoyItemRow | null = null;
    const nextRows = rows.map((r) => {
      if (r.user_id === userId && r.id === id) {
        found = {
          ...r,
          completed,
          completed_at: completed ? now : null,
          updated_at: now,
        };
        return found;
      }
      return r;
    });
    return { nextRows, result: found };
  }) as JoyItemRow | null;
  if (!updated) throw new AppHttpError("Item not found.", 404, "NOT_FOUND");
  return updated;
}

// Travel Bucket List
export async function listTravelItems(userId: string): Promise<TravelItemRow[]> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return [];
    const snap = await userCollection(db, userId, "travel_items")
      .orderBy("created_at", "desc")
      .get();
    return snap.docs.map((d) => d.data() as TravelItemRow);
  }
  if (!isLocalHarnessAllowed()) return [];
  return getHarnessCollection<TravelItemRow>("travel_items", userId).sort(
    (a, b) => b.created_at.localeCompare(a.created_at)
  );
}

export async function createTravelItem(
  userId: string,
  input: {
    destination: string;
    planned_date_local?: string | null;
    budget_minor: number;
    currency: string;
    notes: string;
  }
): Promise<TravelItemRow> {
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const row: TravelItemRow = {
    id,
    user_id: userId,
    destination: sanitizePlainText(input.destination, 160),
    planned_date_local: input.planned_date_local ?? null,
    budget_minor: input.budget_minor,
    currency: input.currency.toUpperCase(),
    visited: false,
    notes: sanitizePlainText(input.notes, 500),
    created_at: now,
    updated_at: now,
  };
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    await userCollection(db, userId, "travel_items").doc(id).set(row);
    return row;
  }
  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  return mutateHarnessCollection<TravelItemRow>("travel_items", userId, (rows) => ({
    nextRows: [...rows, row],
    result: row,
  })) as TravelItemRow;
}

export async function toggleTravelVisited(
  userId: string,
  id: string,
  visited: boolean
): Promise<TravelItemRow> {
  const now = new Date().toISOString();
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const ref = userCollection(db, userId, "travel_items").doc(id);
    const snap = await ref.get();
    if (!snap.exists) throw new AppHttpError("Destination not found.", 404, "NOT_FOUND");
    const next: TravelItemRow = {
      ...(snap.data() as TravelItemRow),
      visited,
      updated_at: now,
    };
    await ref.set(next);
    return next;
  }
  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const updated = mutateHarnessCollection<TravelItemRow>(
    "travel_items",
    userId,
    (rows) => {
      let found: TravelItemRow | null = null;
      const nextRows = rows.map((r) => {
        if (r.user_id === userId && r.id === id) {
          found = { ...r, visited, updated_at: now };
          return found;
        }
        return r;
      });
      return { nextRows, result: found };
    }
  ) as TravelItemRow | null;
  if (!updated) throw new AppHttpError("Destination not found.", 404, "NOT_FOUND");
  return updated;
}

// Future-Self Letters (Q2 hard server-side reveal lock + Q3 AES-256-GCM envelope)
export async function createFutureLetter(
  userId: string,
  input: { title: string; reveal_date_local: string; body: string }
): Promise<SafeFutureLetterDTO> {
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const encrypted = encryptSecret(sanitizePlainText(input.body, 8000));
  const row: FutureLetterRow = {
    id,
    user_id: userId,
    title: sanitizePlainText(input.title, 160),
    reveal_date_local: input.reveal_date_local,
    ciphertext: encrypted.encryptedKey,
    iv: encrypted.keyIv,
    auth_tag: encrypted.keyAuthTag,
    created_at: now,
    updated_at: now,
  };
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    await userCollection(db, userId, "future_letters").doc(id).set(row);
  } else if (isLocalHarnessAllowed()) {
    mutateHarnessCollection<FutureLetterRow>("future_letters", userId, (rows) => ({
      nextRows: [...rows, row],
      result: row,
    }));
  } else {
    throw new AppHttpError("Database unavailable", 503);
  }
  return {
    id: row.id,
    title: row.title,
    reveal_date_local: row.reveal_date_local,
    unlocked: false,
    body: null,
    created_at: row.created_at,
  };
}

export async function listFutureLettersSafe(
  userId: string,
  todayLocal: string
): Promise<SafeFutureLetterDTO[]> {
  let rows: FutureLetterRow[];
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return [];
    const snap = await userCollection(db, userId, "future_letters")
      .orderBy("reveal_date_local", "asc")
      .get();
    rows = snap.docs.map((d) => d.data() as FutureLetterRow);
  } else if (isLocalHarnessAllowed()) {
    rows = getHarnessCollection<FutureLetterRow>("future_letters", userId).sort(
      (a, b) => a.reveal_date_local.localeCompare(b.reveal_date_local)
    );
  } else {
    rows = [];
  }

  return rows.map((row) => {
    const unlocked = row.reveal_date_local <= todayLocal;
    let body: string | null = null;
    if (unlocked) {
      try {
        body = decryptSecret({
          encryptedKey: row.ciphertext,
          keyIv: row.iv,
          keyAuthTag: row.auth_tag,
        });
      } catch {
        body = null;
      }
    }
    return {
      id: row.id,
      title: row.title,
      reveal_date_local: row.reveal_date_local,
      unlocked,
      body,
      created_at: row.created_at,
    };
  });
}

export async function deleteFutureLetter(
  userId: string,
  id: string
): Promise<void> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Database unavailable", 503);
    const ref = userCollection(db, userId, "future_letters").doc(id);
    const snap = await ref.get();
    if (!snap.exists) throw new AppHttpError("Letter not found.", 404, "NOT_FOUND");
    await ref.delete();
    return;
  }
  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const removed = mutateHarnessCollection<FutureLetterRow>(
    "future_letters",
    userId,
    (rows) => {
      const exists = rows.some((r) => r.user_id === userId && r.id === id);
      return {
        nextRows: rows.filter((r) => !(r.user_id === userId && r.id === id)),
        result: exists,
      };
    }
  ) as boolean;
  if (!removed) throw new AppHttpError("Letter not found.", 404, "NOT_FOUND");
}
