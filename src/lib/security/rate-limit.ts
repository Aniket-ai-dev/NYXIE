import crypto from "node:crypto";
import { isFirebaseConfigured, isLocalHarnessAllowed } from "@/lib/env";
import { getAdminDb } from "@/lib/firebase/admin";
import { recordSecurityEvent } from "@/lib/security/audit";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAtMs: number;
  retryAfterSeconds: number;
  unavailable?: boolean;
}

export interface RateLimitStore {
  hit(key: string, limit: number, windowMs: number): Promise<RateLimitResult>;
}

interface MemoryBucket {
  timestamps: number[];
  expiresAtMs: number;
}

const MAX_MEMORY_BUCKETS = 5_000;
const memoryBuckets = new Map<string, MemoryBucket>();

function pruneMemoryBuckets(now: number): void {
  if (memoryBuckets.size < MAX_MEMORY_BUCKETS) return;
  for (const [k, v] of memoryBuckets.entries()) {
    if (v.expiresAtMs <= now) {
      memoryBuckets.delete(k);
    }
  }
  while (memoryBuckets.size >= MAX_MEMORY_BUCKETS) {
    const oldestKey = memoryBuckets.keys().next().value;
    if (!oldestKey) break;
    memoryBuckets.delete(oldestKey);
  }
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  const windowStart = now - windowMs;

  pruneMemoryBuckets(now);

  const bucket = memoryBuckets.get(key) ?? {
    timestamps: [],
    expiresAtMs: now + windowMs,
  };
  bucket.timestamps = bucket.timestamps.filter((ts) => ts > windowStart);
  bucket.expiresAtMs = now + windowMs;

  if (bucket.timestamps.length >= limit) {
    const oldest = bucket.timestamps[0] ?? now;
    const resetAtMs = oldest + windowMs;
    memoryBuckets.set(key, bucket);
    return {
      allowed: false,
      remaining: 0,
      resetAtMs,
      retryAfterSeconds: Math.max(1, Math.ceil((resetAtMs - now) / 1000)),
    };
  }

  bucket.timestamps.push(now);
  memoryBuckets.set(key, bucket);
  const resetAtMs = now + windowMs;

  return {
    allowed: true,
    remaining: Math.max(0, limit - bucket.timestamps.length),
    resetAtMs,
    retryAfterSeconds: 0,
  };
}

export function clearRateLimitBuckets(): void {
  memoryBuckets.clear();
}

const UPSTASH_ATOMIC_LUA = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return {current, ttl}
`;

export function createUpstashRateLimitStore(
  restUrl: string,
  restToken: string,
  fetchImpl: typeof fetch = fetch
): RateLimitStore {
  const baseUrl = restUrl.replace(/\/+$/, "");
  return {
    async hit(key, limit, windowMs): Promise<RateLimitResult> {
      const hashedKey = `rl:${crypto.createHash("sha256").update(key).digest("hex")}`;
      const res = await fetchImpl(baseUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${restToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify([
          "EVAL",
          UPSTASH_ATOMIC_LUA,
          "1",
          hashedKey,
          String(Math.max(1000, Math.round(windowMs))),
        ]),
        signal: AbortSignal.timeout(4000),
      });

      if (!res.ok) {
        throw new Error(`Upstash rate limit HTTP ${res.status}`);
      }
      const data = (await res.json()) as { result?: [number, number] };
      if (
        !Array.isArray(data.result) ||
        typeof data.result[0] !== "number" ||
        typeof data.result[1] !== "number"
      ) {
        throw new Error("Invalid Upstash rate limit response.");
      }

      const [count, pttl] = data.result;
      const now = Date.now();
      const resetAtMs = now + Math.max(1000, pttl);
      if (count > limit) {
        return {
          allowed: false,
          remaining: 0,
          resetAtMs,
          retryAfterSeconds: Math.max(1, Math.ceil(pttl / 1000)),
        };
      }
      return {
        allowed: true,
        remaining: Math.max(0, limit - count),
        resetAtMs,
        retryAfterSeconds: 0,
      };
    },
  };
}

export function createFirestoreRateLimitStore(): RateLimitStore {
  return {
    async hit(key, limit, windowMs): Promise<RateLimitResult> {
      const db = getAdminDb();
      if (!db) {
        throw new Error("Firestore unavailable for rate limiting.");
      }
      const docId = crypto.createHash("sha256").update(key).digest("hex");
      const ref = db.collection("_rate_limits").doc(docId);
      const now = Date.now();

      return db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const existing = snap.exists
          ? (snap.data() as {
              count?: number;
              resetAtMs?: number;
            })
          : null;

        if (!existing || typeof existing.resetAtMs !== "number" || existing.resetAtMs <= now) {
          const resetAtMs = now + windowMs;
          tx.set(ref, {
            count: 1,
            resetAtMs,
            expiresAt: new Date(resetAtMs + 60_000),
            updated_at: new Date(now).toISOString(),
          });
          return {
            allowed: true,
            remaining: Math.max(0, limit - 1),
            resetAtMs,
            retryAfterSeconds: 0,
          };
        }

        const currentCount = existing.count ?? 0;
        const resetAtMs = existing.resetAtMs;
        if (currentCount >= limit) {
          return {
            allowed: false,
            remaining: 0,
            resetAtMs,
            retryAfterSeconds: Math.max(1, Math.ceil((resetAtMs - now) / 1000)),
          };
        }

        const nextCount = currentCount + 1;
        tx.update(ref, {
          count: nextCount,
          updated_at: new Date(now).toISOString(),
        });
        return {
          allowed: true,
          remaining: Math.max(0, limit - nextCount),
          resetAtMs,
          retryAfterSeconds: 0,
        };
      });
    },
  };
}

let overrideRateLimitStore: RateLimitStore | null = null;

export function setRateLimitStoreForTest(store: RateLimitStore | null): void {
  overrideRateLimitStore = store;
}

function isIsolatedLocalMode(): boolean {
  return (
    process.env.VITEST === "true" ||
    isLocalHarnessAllowed() ||
    process.env.NODE_ENV !== "production"
  );
}

/**
 * 3-tier race-safe rate limiter (FIX-014):
 *  1) Upstash Redis REST atomic Lua script (when UPSTASH_REDIS_REST_URL/TOKEN set)
 *  2) Firestore atomic transaction counter `_rate_limits/{sha256}` (production fallback)
 *  3) Bounded in-memory TTL store strictly in local harness / Vitest / non-prod dev
 *  4) Fail closed (unavailable=true -> HTTP 503) if production has no shared backend
 *     or if the configured backend errors. Never falls back silently to memory in prod.
 */
export async function checkRateLimitAsync(
  key: string,
  limit: number,
  windowMs: number
): Promise<RateLimitResult> {
  const safeKeyScope = key.split(":").slice(0, 2).join(":") || "rate";

  if (overrideRateLimitStore) {
    try {
      return await overrideRateLimitStore.hit(key, limit, windowMs);
    } catch {
      recordSecurityEvent("rate_limit.unavailable", {
        key: safeKeyScope,
        reason: "override_store_error",
      });
      return {
        allowed: false,
        remaining: 0,
        resetAtMs: Date.now() + 30_000,
        retryAfterSeconds: 30,
        unavailable: true,
      };
    }
  }

  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (upstashUrl && upstashToken) {
    try {
      return await createUpstashRateLimitStore(upstashUrl, upstashToken).hit(
        key,
        limit,
        windowMs
      );
    } catch {
      recordSecurityEvent("rate_limit.unavailable", {
        key: safeKeyScope,
        reason: "upstash_store_error",
      });
      return {
        allowed: false,
        remaining: 0,
        resetAtMs: Date.now() + 30_000,
        retryAfterSeconds: 30,
        unavailable: true,
      };
    }
  }

  if (isFirebaseConfigured()) {
    try {
      return await createFirestoreRateLimitStore().hit(key, limit, windowMs);
    } catch {
      recordSecurityEvent("rate_limit.unavailable", {
        key: safeKeyScope,
        reason: "firestore_store_error",
      });
      return {
        allowed: false,
        remaining: 0,
        resetAtMs: Date.now() + 30_000,
        retryAfterSeconds: 30,
        unavailable: true,
      };
    }
  }

  if (isIsolatedLocalMode()) {
    return checkRateLimit(key, limit, windowMs);
  }

  recordSecurityEvent("rate_limit.unavailable", {
    key: safeKeyScope,
    reason: "no_shared_backend",
  });
  return {
    allowed: false,
    remaining: 0,
    resetAtMs: Date.now() + 30_000,
    retryAfterSeconds: 30,
    unavailable: true,
  };
}
