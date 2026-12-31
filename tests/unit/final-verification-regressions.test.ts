import dns from "node:dns";
import { EventEmitter } from "node:events";
import https from "node:https";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_PUSH_RESPONSE_BYTES,
  sendBoundedPushHttpsRequest,
} from "@/modules/notifications/push";
import {
  createWallet,
  createTransaction,
  deleteTransaction,
  deleteWallet,
  getWalletById,
  updateTransaction,
} from "@/modules/finance/service";
import {
  OFFLINE_MAX_RETRIES,
  replayOfflineQueue,
  type SyncStoreAdapter,
} from "@/lib/offline/sync-engine";
import type { SyncQueueItem } from "@/lib/offline/db";
import {
  checkRateLimitAsync,
  clearRateLimitBuckets,
  createUpstashRateLimitStore,
  setRateLimitStoreForTest,
} from "@/lib/security/rate-limit";
import {
  createSsrfSafePushAgent,
  isAllowedPushEndpointUrl,
  isPrivateOrReservedIp,
} from "@/lib/security/push-url";
import {
  resetHarnessState,
  signHarnessSessionToken,
  verifyHarnessSessionToken,
  revokeHarnessSessionToken,
} from "@/services/database/harness";

function makeMemoryQueue(initial: SyncQueueItem[]): {
  store: SyncStoreAdapter;
  items: () => SyncQueueItem[];
} {
  let rows = initial.map((x) => ({ ...x }));
  return {
    items: () => rows,
    store: {
      async listAll() {
        return rows.map((x) => ({ ...x }));
      },
      async add(item) {
        const id = rows.length + 1;
        rows.push({ ...item, id });
        return id;
      },
      async update(id, patch) {
        rows = rows.map((r) => (r.id === id ? { ...r, ...patch } : r));
      },
      async remove(id) {
        rows = rows.filter((r) => r.id !== id);
      },
    },
  };
}

describe("Final verification regression invariants", () => {
  beforeEach(() => {
    resetHarnessState();
    clearRateLimitBuckets();
    setRateLimitStoreForTest(null);
  });

  afterEach(() => {
    setRateLimitStoreForTest(null);
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("[OFFLINE-FAIL-CLOSED] never replays owned queued items when activeUserId is undefined", async () => {
    const queue = makeMemoryQueue([
      {
        id: 1,
        idempotencyKey: "k-1",
        endpoint: "/api/tasks",
        method: "POST",
        payload: { title: "Alice private offline task" },
        entityType: "task",
        title: "Task: Alice",
        ownerUserId: "user-alice",
        status: "pending",
        retryCount: 0,
        lastError: null,
        createdAt: new Date().toISOString(),
      },
    ]);
    const fetchSpy = vi.fn();

    const summary = await replayOfflineQueue({
      store: queue.store,
      fetchImpl: fetchSpy as unknown as typeof fetch,
      activeUserId: undefined,
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(summary.synced).toBe(0);
    expect(queue.items()[0]?.status).toBe("pending");
  });

  it("[OFFLINE-RETRY-CAP] pauses on 403 and stops transient retries at OFFLINE_MAX_RETRIES", async () => {
    const forbiddenQueue = makeMemoryQueue([
      {
        id: 1,
        idempotencyKey: "k-403",
        endpoint: "/api/tasks",
        method: "POST",
        payload: { title: "T" },
        entityType: "task",
        title: "T",
        ownerUserId: "user-a",
        status: "pending",
        retryCount: 0,
        lastError: null,
        createdAt: new Date().toISOString(),
      },
    ]);
    const res403 = await replayOfflineQueue({
      store: forbiddenQueue.store,
      activeUserId: "user-a",
      fetchImpl: vi.fn(async () =>
        new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 })
      ) as unknown as typeof fetch,
    });
    expect(res403.authRequired).toBe(1);
    expect(forbiddenQueue.items()[0]?.status).toBe("auth_required");

    const retryQueue = makeMemoryQueue([
      {
        id: 2,
        idempotencyKey: "k-500",
        endpoint: "/api/tasks",
        method: "POST",
        payload: { title: "T2" },
        entityType: "task",
        title: "T2",
        ownerUserId: "user-a",
        status: "pending",
        retryCount: OFFLINE_MAX_RETRIES - 1,
        lastError: null,
        createdAt: new Date().toISOString(),
      },
    ]);
    await replayOfflineQueue({
      store: retryQueue.store,
      activeUserId: "user-a",
      fetchImpl: vi.fn(async () =>
        new Response(JSON.stringify({ error: "Oops" }), { status: 500 })
      ) as unknown as typeof fetch,
    });
    expect(retryQueue.items()[0]?.status).toBe("failed");
    expect(retryQueue.items()[0]?.retryCount).toBe(OFFLINE_MAX_RETRIES);
  });

  it("[RATE-LOG] emits privacy-safe rate_limit.unavailable event without leaking secrets", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const secretToken = "super-secret-upstash-token-xyz";
    setRateLimitStoreForTest({
      async hit() {
        throw new Error(`Connection failed with Bearer ${secretToken}`);
      },
    });

    const result = await checkRateLimitAsync("finance:tx:user-123", 10, 60_000);
    expect(result.unavailable).toBe(true);
    expect(result.allowed).toBe(false);

    const logCalls = warnSpy.mock.calls.flat().join(" ");
    expect(logCalls).toContain("rate_limit.unavailable");
    expect(logCalls).not.toContain(secretToken);
    expect(logCalls).not.toContain("user-123");
  });

  it("[RATE-CONCURRENCY] enforces limit atomically under parallel Upstash-like hits and TTL expiry", async () => {
    let counter = 0;
    let pttl = 10_000;
    const mockFetch = vi.fn(async () => {
      counter += 1;
      return new Response(JSON.stringify({ result: [counter, pttl] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const store = createUpstashRateLimitStore(
      "https://mock-upstash.example.com",
      "mock-token",
      mockFetch as unknown as typeof fetch
    );
    const hits = await Promise.all(
      Array.from({ length: 5 }, () => store.hit("ip:test", 3, 10_000))
    );
    expect(hits.filter((h) => h.allowed).length).toBe(3);
    expect(hits.filter((h) => !h.allowed).length).toBe(2);

    // Simulate TTL expiry reset
    counter = 0;
    pttl = 10_000;
    const afterExpiry = await store.hit("ip:test", 3, 10_000);
    expect(afterExpiry.allowed).toBe(true);
    expect(afterExpiry.remaining).toBe(2);
  });

  it("[SSRF-AGENT] blocks loopback/private/IPv4-mapped/metadata IPs at connection-time socket lookup", async () => {
    expect(isAllowedPushEndpointUrl("https://user:pass@fcm.googleapis.com/fcm/send/1")).toBe(false);
    expect(isAllowedPushEndpointUrl("https://fcm.googleapis.com:8443/fcm/send/1")).toBe(false);
    expect(isAllowedPushEndpointUrl("https://fcm.googleapis.com.evil.com/fcm/send/1")).toBe(false);
    expect(isPrivateOrReservedIp("::ffff:127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("::ffff:7f00:1")).toBe(true);
    expect(isPrivateOrReservedIp("::1")).toBe(true);
    expect(isPrivateOrReservedIp("fd00::1")).toBe(true);
    expect(isPrivateOrReservedIp("fe80::1")).toBe(true);
    expect(isPrivateOrReservedIp("169.254.169.254")).toBe(true);
    expect(isPrivateOrReservedIp("100.64.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("142.250.190.46")).toBe(false);

    const badIps = ["127.0.0.1", "169.254.169.254", "::1", "::ffff:127.0.0.1", "10.0.0.5"];
    for (const badIp of badIps) {
      vi.spyOn(dns, "lookup").mockImplementationOnce(
        ((_host: string, _opts: unknown, cb: (e: null, a: dns.LookupAddress[]) => void) => {
          cb(null, [{ address: badIp, family: badIp.includes(":") ? 6 : 4 }]);
        }) as unknown as typeof dns.lookup
      );

      const agent = createSsrfSafePushAgent();
      const err = await new Promise<Error | null>((resolve) => {
        const req = https.request(
          {
            hostname: "fcm.googleapis.com",
            port: 443,
            path: "/fcm/send/test",
            method: "POST",
            agent,
          },
          () => resolve(null)
        );
        req.on("error", (e) => resolve(e));
        req.end();
      });

      expect(err).toBeInstanceOf(Error);
      expect(err?.message).toMatch(/restricted IP address/i);
    }

    // Unapproved hostname blocked before dns.lookup even runs
    const agent = createSsrfSafePushAgent();
    const hostErr = await new Promise<Error | null>((resolve) => {
      const req = https.request(
        { hostname: "evil.example.com", port: 443, path: "/", agent },
        () => resolve(null)
      );
      req.on("error", (e) => resolve(e));
      req.end();
    });
    expect(hostErr?.message).toMatch(/unapproved host/i);
  });

  it("[SSRF-REBINDING] blocks DNS rebinding when second lookup flips from public IP to loopback", async () => {
    let call = 0;
    vi.spyOn(dns, "lookup").mockImplementation(
      ((_host: string, _opts: unknown, cb: (e: null, a: dns.LookupAddress[]) => void) => {
        call += 1;
        cb(null, [
          {
            address: call === 1 ? "142.250.190.46" : "127.0.0.1",
            family: 4,
          },
        ]);
      }) as unknown as typeof dns.lookup
    );
    // Simulate preflight passing with public IP, then connect-time lookup returning 127.0.0.1
    const agent = createSsrfSafePushAgent();
    await new Promise<void>((resolve) => {
      dns.lookup("fcm.googleapis.com", { all: true }, (_err, list) => {
        expect(isPrivateOrReservedIp(list[0]!.address)).toBe(false);
        resolve();
      });
    });

    const connectErr = await new Promise<Error | null>((resolve) => {
      const req = https.request(
        { hostname: "fcm.googleapis.com", port: 443, path: "/fcm/send/reb", agent },
        () => resolve(null)
      );
      req.on("error", (e) => resolve(e));
      req.end();
    });
    expect(connectErr?.message).toMatch(/restricted IP address/i);
  });

  it("[PUSH-BODY-CAP-AND-REDIRECT] rejects 302 redirects and destroys responses exceeding 64 KiB", async () => {
    const fakeAgent = createSsrfSafePushAgent();
    const makeFakeReq = (
      statusCode: number,
      chunks: Buffer[],
      headers: Record<string, string> = {}
    ) => {
      const req = Object.assign(new EventEmitter(), {
        write: vi.fn(),
        destroy: vi.fn(),
        end: vi.fn(() => {
          queueMicrotask(() => {
            const res = Object.assign(new EventEmitter(), {
              statusCode,
              headers,
              destroy: vi.fn(),
            });
            cbRef(res);
            for (const ch of chunks) res.emit("data", ch);
            res.emit("end");
          });
        }),
      });
      let cbRef: (res: unknown) => void = () => {};
      vi.spyOn(https, "request").mockImplementationOnce(((_opts: unknown, cb: (res: unknown) => void) => {
        cbRef = cb;
        return req as unknown as ReturnType<typeof https.request>;
      }) as unknown as typeof https.request);
      return req;
    };

    // 1) HTTP 302 redirect rejected without following Location header
    makeFakeReq(302, [Buffer.from("redirect")], {
      location: "https://169.254.169.254/latest/meta-data/",
    });
    await expect(
      sendBoundedPushHttpsRequest(
        {
          method: "POST",
          endpoint: "https://fcm.googleapis.com/fcm/send/1",
          headers: {},
          body: null,
        },
        fakeAgent,
        5000
      )
    ).rejects.toMatchObject({ statusCode: 302 });

    // 2) Oversized > 64 KiB response aborted & destroyed immediately
    const reqBig = makeFakeReq(201, [
      Buffer.alloc(40_000, "a"),
      Buffer.alloc(40_000, "b"),
    ]);
    await expect(
      sendBoundedPushHttpsRequest(
        {
          method: "POST",
          endpoint: "https://fcm.googleapis.com/fcm/send/2",
          headers: {},
          body: null,
        },
        fakeAgent,
        5000
      )
    ).rejects.toThrow(new RegExp(`exceeded ${MAX_PUSH_RESPONSE_BYTES} byte limit`));
    expect(reqBig.destroy).toHaveBeenCalled();
  });

  it("[FIN-TRANSFER] handles concurrent-style transfers, reversal, WALLET_IN_USE, and overdraft policy", async () => {
    const uid = "fin-user-1";
    const wA = await createWallet(uid, {
      name: "Bank",
      type: "bank",
      currency: "INR",
      opening_balance_minor: 100000,
    });
    const wB = await createWallet(uid, {
      name: "Savings",
      type: "savings",
      currency: "INR",
      opening_balance_minor: 20000,
    });

    // Reject same-wallet transfer
    await expect(
      createTransaction(uid, {
        wallet_id: wA.id,
        destination_wallet_id: wA.id,
        type: "transfer",
        status: "actual",
        amount_minor: 5000,
        currency: "INR",
        category_name: "Transfer",
        payment_method: "bank",
        merchant_or_title: "Bad transfer",
        notes: "",
        source_module: "manual",
      })
    ).rejects.toMatchObject({ code: "SAME_WALLET_TRANSFER" });

    // Sequential/parallel transfer batch preserves exact zero-sum net
    const batch = await Promise.all([
      createTransaction(uid, {
        wallet_id: wA.id,
        destination_wallet_id: wB.id,
        type: "transfer",
        status: "actual",
        amount_minor: 30000,
        currency: "INR",
        category_name: "Transfer",
        payment_method: "bank",
        merchant_or_title: "T1",
        notes: "",
        source_module: "manual",
      }),
      createTransaction(uid, {
        wallet_id: wA.id,
        destination_wallet_id: wB.id,
        type: "transfer",
        status: "actual",
        amount_minor: 20000,
        currency: "INR",
        category_name: "Transfer",
        payment_method: "bank",
        merchant_or_title: "T2",
        notes: "",
        source_module: "manual",
      }),
    ]);

    expect((await getWalletById(uid, wA.id))?.current_balance_minor).toBe(50000);
    expect((await getWalletById(uid, wB.id))?.current_balance_minor).toBe(70000);

    // Deleting referenced wallet is rejected 409 WALLET_IN_USE
    await expect(deleteWallet(uid, wA.id)).rejects.toMatchObject({
      status: 409,
      code: "WALLET_IN_USE",
    });

    // Update reverses prior debit/credit and applies new amount atomically
    await updateTransaction(uid, batch[0].transaction.id, { amount_minor: 10000 });
    expect((await getWalletById(uid, wA.id))?.current_balance_minor).toBe(70000);
    expect((await getWalletById(uid, wB.id))?.current_balance_minor).toBe(50000);

    // Delete reverses atomically
    await deleteTransaction(uid, batch[0].transaction.id);
    await deleteTransaction(uid, batch[1].transaction.id);
    expect((await getWalletById(uid, wA.id))?.current_balance_minor).toBe(100000);
    expect((await getWalletById(uid, wB.id))?.current_balance_minor).toBe(20000);

    // Delete unreferenced wallet succeeds
    await deleteWallet(uid, wB.id);
    expect(await getWalletById(uid, wB.id)).toBeNull();

    // Document current overdraft policy: expenses exceeding balance succeed (negative balance allowed)
    await createTransaction(uid, {
      wallet_id: wA.id,
      type: "expense",
      status: "actual",
      amount_minor: 120000,
      currency: "INR",
      category_name: "Bills",
      payment_method: "card",
      merchant_or_title: "Overdraft check",
      notes: "",
      source_module: "manual",
    });
    expect((await getWalletById(uid, wA.id))?.current_balance_minor).toBe(-20000);
  });

  it("[HARNESS-REVOKE] revokes harness session jti immediately", () => {
    const token = signHarnessSessionToken("u-logout");
    expect(verifyHarnessSessionToken(token)).toBe("u-logout");
    revokeHarnessSessionToken(token);
    expect(verifyHarnessSessionToken(token)).toBeNull();
  });

  it("[HEADERS-CONFIG] applies security headers to /api/* and HSTS when FORCE_HSTS=1", async () => {
    vi.stubEnv("FORCE_HSTS", "1");
    vi.resetModules();
    const { default: nextConfig } = await import("../../next.config");
    const headerRules = await nextConfig.headers!();
    const catchAll = headerRules.find((r) => r.source === "/(.*)");
    expect(catchAll).toBeDefined();
    const map = new Map(catchAll!.headers.map((h) => [h.key.toLowerCase(), h.value]));
    expect(map.get("x-frame-options")).toBe("DENY");
    expect(map.get("x-content-type-options")).toBe("nosniff");
    expect(map.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(map.get("permissions-policy")).toContain("camera=()");
    expect(map.get("strict-transport-security")).toBe(
      "max-age=31536000; includeSubDomains"
    );
    expect(map.get("content-security-policy")).not.toContain("'unsafe-inline' https://www.googletagmanager");
  });
});
