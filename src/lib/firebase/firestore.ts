import crypto from "node:crypto";
import type {
  CollectionReference,
  DocumentReference,
  Firestore,
  Transaction,
} from "firebase-admin/firestore";

export const IDEMPOTENCY_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function userDoc(db: Firestore, userId: string): DocumentReference {
  return db.collection("users").doc(userId);
}

export function userMetaDoc(
  db: Firestore,
  userId: string,
  metaKey:
    | "profile"
    | "preferences"
    | "settings"
    | "notification_preferences"
    | "ai_preferences"
    | "nutrition_goals"
): DocumentReference {
  return userDoc(db, userId).collection("meta").doc(metaKey);
}

export function userCollection(
  db: Firestore,
  userId: string,
  name: string
): CollectionReference {
  return userDoc(db, userId).collection(name);
}

export function hashIdempotencyKey(key: string): string {
  return crypto.createHash("sha256").update(key).digest("hex");
}

export function idempotencyDoc(
  db: Firestore,
  userId: string,
  key: string
): DocumentReference {
  return userCollection(db, userId, "_idempotency").doc(
    hashIdempotencyKey(key)
  );
}

export function buildIdempotencyExpiryDate(nowMs: number = Date.now()): Date {
  return new Date(nowMs + IDEMPOTENCY_TTL_MS);
}

/**
 * Runs an idempotent Firestore transaction for a user-scoped collection document.
 * If `idempotencyKey` was already recorded in `/users/{userId}/_idempotency/{hash}`,
 * returns the existing target document without duplicating writes.
 */
export async function runIdempotentCreate<T extends { id: string }>(
  db: Firestore,
  params: {
    userId: string;
    collectionName: string;
    idempotencyKey?: string | null;
    buildRow: (docId: string, tx: Transaction) => Promise<T> | T;
    afterWrite?: (row: T, tx: Transaction) => Promise<void> | void;
  }
): Promise<{ row: T; deduplicated: boolean }> {
  const colRef = userCollection(db, params.userId, params.collectionName);

  return db.runTransaction(async (tx) => {
    if (params.idempotencyKey) {
      const idemRef = idempotencyDoc(
        db,
        params.userId,
        `${params.collectionName}:${params.idempotencyKey}`
      );
      const idemSnap = await tx.get(idemRef);
      if (idemSnap.exists) {
        const targetId = idemSnap.data()?.entityId as string | undefined;
        if (targetId) {
          const existingSnap = await tx.get(colRef.doc(targetId));
          if (existingSnap.exists) {
            return {
              row: existingSnap.data() as T,
              deduplicated: true,
            };
          }
        }
      }
    }

    const docRef = colRef.doc();
    const row = await params.buildRow(docRef.id, tx);
    tx.set(docRef, row);

    if (params.idempotencyKey) {
      const idemRef = idempotencyDoc(
        db,
        params.userId,
        `${params.collectionName}:${params.idempotencyKey}`
      );
      tx.set(idemRef, {
        method: "POST",
        entityCollection: params.collectionName,
        entityId: row.id,
        created_at: new Date().toISOString(),
        expiresAt: buildIdempotencyExpiryDate(),
      });
    }

    if (params.afterWrite) {
      await params.afterWrite(row, tx);
    }

    return { row, deduplicated: false };
  });
}

/**
 * Checks/records a SHA-256 hashed idempotency entry with a 30-day expiresAt
 * inside an existing Firestore transaction for PATCH/DELETE endpoints.
 */
export async function readIdempotencyRecord(
  tx: Transaction,
  db: Firestore,
  userId: string,
  scope: string,
  idempotencyKey?: string | null
): Promise<{ response?: unknown; entityId?: string } | null> {
  if (!idempotencyKey) return null;
  const ref = idempotencyDoc(db, userId, `${scope}:${idempotencyKey}`);
  const snap = await tx.get(ref);
  if (!snap.exists) return null;
  return snap.data() as { response?: unknown; entityId?: string };
}

export function writeIdempotencyRecord(
  tx: Transaction,
  db: Firestore,
  userId: string,
  scope: string,
  method: "POST" | "PATCH" | "DELETE",
  entityCollection: string,
  entityId: string,
  idempotencyKey?: string | null,
  response?: unknown
): void {
  if (!idempotencyKey) return;
  const ref = idempotencyDoc(db, userId, `${scope}:${idempotencyKey}`);
  tx.set(ref, {
    method,
    entityCollection,
    entityId,
    ...(response !== undefined ? { response } : {}),
    created_at: new Date().toISOString(),
    expiresAt: buildIdempotencyExpiryDate(),
  });
}
