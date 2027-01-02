// @vitest-environment node
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { decryptSecret, encryptSecret } from "@/lib/crypto/encryption";
import { isLocalHarnessAllowed } from "@/lib/env";
import {
  addMinor,
  formatMinorCurrency,
  getCurrencyMinorDigits,
  minorToDecimalInput,
  parseMajorToMinor,
  subtractMinor,
} from "@/lib/money";
import {
  enqueueOfflineMutation,
  OFFLINE_MAX_RETRIES,
  replayOfflineQueue,
  type SyncStoreAdapter,
} from "@/lib/offline/sync-engine";
import type { SyncQueueItem } from "@/lib/offline/db";
import { getTrustedClientIp } from "@/lib/security/client-ip";
import { verifySameOriginRequest } from "@/lib/security/csrf";
import {
  isAllowedPushEndpointUrl,
  isPrivateOrReservedIp,
} from "@/lib/security/push-url";
import {
  checkRateLimit,
  checkRateLimitAsync,
  clearRateLimitBuckets,
  createUpstashRateLimitStore,
  setRateLimitStoreForTest,
} from "@/lib/security/rate-limit";
import { sanitizeFilename } from "@/lib/security/sanitize";
import {
  ensureHarnessUserIdentity,
  loadHarnessState,
  resetHarnessState,
  revokeHarnessSessionToken,
  saveHarnessState,
  signHarnessSessionToken,
  verifyHarnessSessionToken,
} from "@/services/database/harness";
import { exportUserSnapshot } from "@/services/database/identity";
import {
  computeBudgetSnapshot,
  computeTransactionWalletDeltas,
  createBudget,
  createTransaction,
  createWallet,
  deleteTransaction,
  deleteWallet,
  getWalletById,
  listTransactions,
  updateTransaction,
} from "@/modules/finance/service";
import {
  addShoppingListItem,
  confirmShoppingListPurchase,
  createProduct,
  createShoppingList,
  deleteShoppingList,
  deleteShoppingListItem,
  listProducts,
  updateShoppingListItem,
} from "@/modules/ration/service";
import {
  createMeal,
  createMealEntry,
  pushMealIngredientsToShoppingList,
} from "@/modules/nutrition/service";
import { createGoal, updateGoalProgress } from "@/modules/goals/service";
import { pushSubscribeSchema } from "@/modules/notifications/schema";
import {
  ALWAYS_CONFIRM_AI_TOOLS,
  getAiPreferences,
  runAssistantTurn,
  saveEncryptedAiConnection,
  undoAiAction,
} from "@/modules/ai/service";
import { executeValidatedAiTool } from "@/modules/ai/tools";
import { fetchAvailableModelsForApiKey } from "@/modules/ai/providers";
import type { PendingConfirmationAction } from "@/modules/ai/types";

const mockGetAuth = vi.fn();
vi.mock("@/services/auth/session", () => ({
  getAuthenticatedUser: () => mockGetAuth(),
  requireAuthenticatedUser: async () => {
    const u = await mockGetAuth();
    if (!u) throw new Error("REDIRECT:/login");
    return u;
  },
  FIREBASE_SESSION_COOKIE: "__session",
  LOCAL_SESSION_COOKIE: "lifeos_local_session",
}));

import { POST as receiptUploadRoute } from "@/app/api/finance/receipts/route";
import { GET as receiptDownloadRoute } from "@/app/api/finance/receipts/[...path]/route";
import { POST as notificationsPostRoute } from "@/app/api/notifications/route";
import { POST as cronRoute } from "@/app/api/cron/notifications/route";
import { GET as exportRoute } from "@/app/api/export/route";

const USER_A = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "audita@example.com",
  emailVerified: true,
};

const USER_B = {
  id: "22222222-2222-4222-8222-222222222222",
  email: "auditb@example.com",
  emailVerified: true,
};

// Minimal valid 1x1 PNG bytes (magic bytes + IHDR)
const VALID_PNG_BYTES = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63000100000500010d0a2db40000000049454e44ae426082",
  "hex"
);

function seedUsers() {
  const state = loadHarnessState();
  for (const u of [USER_A, USER_B]) {
    if (!state.users.some((x) => x.id === u.id)) {
      state.users.push({
        id: u.id,
        email: u.email,
        passwordHash: "h",
        passwordSalt: "s",
        emailVerified: true,
        createdAt: new Date().toISOString(),
      });
      ensureHarnessUserIdentity(state, u.id, u.email.split("@")[0]!);
    }
  }
  saveHarnessState(state);
}

describe("NYXIE Remediated Security & Invariant Verification", () => {
  beforeEach(() => {
    resetHarnessState();
    clearRateLimitBuckets();
    setRateLimitStoreForTest(null);
    mockGetAuth.mockReset();
    process.env.ENCRYPTION_KEY =
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    seedUsers();
  });

  afterEach(() => {
    setRateLimitStoreForTest(null);
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  // 1. Firestore rules strict default-deny without overlapping wildcards (FIX-003)
  it("[RULE-01] enforces non-overlapping default-deny firestore.rules and read-only storage.rules", () => {
    const rules = fs.readFileSync(
      path.join(process.cwd(), "firestore.rules"),
      "utf8"
    );
    expect(rules).not.toMatch(
      /match\s+\/users\/\{userId\}\/\{document=\*\*\}[\s\S]*?allow\s+(?:read,\s*)?write:/
    );
    expect(rules).toMatch(
      /match\s+\/users\/\{userId\}\/audit_logs\/\{logId\}[\s\S]*?allow\s+create,\s*update,\s*delete:\s*if\s+false;/
    );
    expect(rules).toMatch(
      /match\s+\/users\/\{userId\}\/_idempotency\/\{docId\}[\s\S]*?allow\s+read,\s*write:\s*if\s+false;/
    );
    expect(rules).toMatch(
      /match\s+\/users\/\{userId\}\/ai_connections\/\{docId\}[\s\S]*?allow\s+read,\s*write:\s*if\s+false;/
    );
    expect(rules).toMatch(
      /match\s+\/_rate_limits\/\{bucketId\}[\s\S]*?allow\s+read,\s*write:\s*if\s+false;/
    );
    const storageRules = fs.readFileSync(
      path.join(process.cwd(), "storage.rules"),
      "utf8"
    );
    expect(storageRules).toContain("allow write: if false;");
    expect(storageRules).toContain("(jpg|jpeg|png|webp|pdf)");
  });

  // 2. Receipt upload magic-byte verification, filename sanitization, ownership & download (FIX-010)
  it("[UPLOAD-01] rejects spoofed content, enforces canonical extension & owner-only receipt paths/downloads", async () => {
    mockGetAuth.mockResolvedValue(USER_A);

    const svgFd = new FormData();
    svgFd.append(
      "file",
      new File(["<svg></svg>"], "evil.svg", { type: "image/svg+xml" })
    );
    expect(
      (
        await receiptUploadRoute(
          new NextRequest("http://127.0.0.1:3100/api/finance/receipts", {
            method: "POST",
            headers: {
              host: "127.0.0.1:3100",
              origin: "http://127.0.0.1:3100",
            },
            body: svgFd,
          })
        )
      ).status
    ).toBe(415);

    const htmlFd = new FormData();
    htmlFd.append(
      "file",
      new File(["<html>test</html>"], "page.html", { type: "text/html" })
    );
    expect(
      (
        await receiptUploadRoute(
          new NextRequest("http://127.0.0.1:3100/api/finance/receipts", {
            method: "POST",
            headers: {
              host: "127.0.0.1:3100",
              origin: "http://127.0.0.1:3100",
            },
            body: htmlFd,
          })
        )
      ).status
    ).toBe(415);

    // Oversized rejected
    const bigFd = new FormData();
    bigFd.append(
      "file",
      new File([new Uint8Array(5 * 1024 * 1024 + 1)], "huge.png", {
        type: "image/png",
      })
    );
    expect(
      (
        await receiptUploadRoute(
          new NextRequest("http://127.0.0.1:3100/api/finance/receipts", {
            method: "POST",
            headers: {
              host: "127.0.0.1:3100",
              origin: "http://127.0.0.1:3100",
            },
            body: bigFd,
          })
        )
      ).status
    ).toBe(413);

    // Spoofed MIME + extension must now be REJECTED (415)
    const spoofFd = new FormData();
    spoofFd.append(
      "file",
      new File(["not-a-real-png"], "../../spoof.html", { type: "image/png" })
    );
    expect(
      (
        await receiptUploadRoute(
          new NextRequest("http://127.0.0.1:3100/api/finance/receipts", {
            method: "POST",
            headers: {
              host: "127.0.0.1:3100",
              origin: "http://127.0.0.1:3100",
            },
            body: spoofFd,
          })
        )
      ).status
    ).toBe(415);

    // Sanitized filename strips traversal `..` and leading dots
    const clean = sanitizeFilename("../../test?.png");
    expect(clean).not.toContain("..");
    expect(clean).not.toContain("/");
    expect(clean.startsWith(".")).toBe(false);

    // Valid PNG magic bytes with hostile `.html` name gets coerced to canonical `.png`
    const validFd = new FormData();
    validFd.append(
      "file",
      new File([VALID_PNG_BYTES], "../../receipt.html", { type: "text/plain" })
    );
    const validRes = await receiptUploadRoute(
      new NextRequest("http://127.0.0.1:3100/api/finance/receipts", {
        method: "POST",
        headers: {
          host: "127.0.0.1:3100",
          origin: "http://127.0.0.1:3100",
        },
        body: validFd,
      })
    );
    expect(validRes.status).toBe(201);
    const validJson = (await validRes.json()) as { receipt_path: string };
    expect(validJson.receipt_path).toMatch(
      new RegExp(`^receipts/${USER_A.id}/[a-z0-9-]+-receipt\\.png$`)
    );

    // Owner download succeeds with safe attachment + nosniff headers
    const pathParts = validJson.receipt_path.replace(/^receipts\//, "").split("/");
    const dlOwner = await receiptDownloadRoute(
      new NextRequest(`http://127.0.0.1:3100/api/finance/${validJson.receipt_path}`),
      { params: Promise.resolve({ path: pathParts }) }
    );
    expect(dlOwner.status).toBe(200);
    expect(dlOwner.headers.get("content-disposition")).toContain("attachment;");
    expect(dlOwner.headers.get("x-content-type-options")).toBe("nosniff");
    expect(dlOwner.headers.get("cache-control")).toContain("no-store");

    // Cross-user download blocked (404)
    mockGetAuth.mockResolvedValue(USER_B);
    const dlOther = await receiptDownloadRoute(
      new NextRequest(`http://127.0.0.1:3100/api/finance/${validJson.receipt_path}`),
      { params: Promise.resolve({ path: pathParts }) }
    );
    expect(dlOther.status).toBe(404);

    // Cross-user receipt_path rejected in createTransaction (403)
    await expect(
      createTransaction(USER_A.id, {
        type: "expense",
        status: "actual",
        amount_minor: 1000,
        currency: "INR",
        category_name: "Test",
        payment_method: "upi",
        merchant_or_title: "Cross-user Receipt",
        notes: "",
        source_module: "manual",
        receipt_path: `receipts/${USER_B.id}/other-users-receipt.png`,
      })
    ).rejects.toThrow(/authenticated user/i);

    fs.rmSync(path.join(process.cwd(), ".tmp", "receipts", USER_A.id), {
      recursive: true,
      force: true,
    });
  });

  // 3. CSRF trusted-origin validation
  it("[CSRF-01] rejects cross-origin Origin/Referer and forged Origin/Host mismatch", () => {
    const blocked = new NextRequest("http://127.0.0.1:3100/api/tasks", {
      method: "POST",
      headers: { host: "127.0.0.1:3100", origin: "https://evil.example" },
    });
    expect(verifySameOriginRequest(blocked)).toBe(false);

    const blockedRef = new NextRequest("http://127.0.0.1:3100/api/tasks", {
      method: "POST",
      headers: { host: "127.0.0.1:3100", referer: "https://evil.example/form" },
    });
    expect(verifySameOriginRequest(blockedRef)).toBe(false);

    const valid = new NextRequest("http://127.0.0.1:3100/api/tasks", {
      method: "POST",
      headers: { host: "127.0.0.1:3100", origin: "http://127.0.0.1:3100" },
    });
    expect(verifySameOriginRequest(valid)).toBe(true);

    // Vercel production alias trusted strictly in production without trusting forged Host headers
    try {
      vi.stubEnv("VERCEL_ENV", "production");
      vi.stubEnv("VERCEL_URL", "nyxie-deploy-hash.vercel.app");
      vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "nyxie-rho.vercel.app");
      vi.stubEnv("VERCEL_BRANCH_URL", "nyxie-git-preview.vercel.app");

      expect(
        verifySameOriginRequest(
          new NextRequest("https://nyxie-rho.vercel.app/api/auth/session", {
            method: "POST",
            headers: {
              host: "nyxie-rho.vercel.app",
              origin: "https://nyxie-rho.vercel.app",
            },
          })
        )
      ).toBe(true);

      expect(
        verifySameOriginRequest(
          new NextRequest("https://nyxie-deploy-hash.vercel.app/api/auth/session", {
            method: "POST",
            headers: {
              host: "nyxie-deploy-hash.vercel.app",
              origin: "https://nyxie-deploy-hash.vercel.app",
            },
          })
        )
      ).toBe(true);

      // Forged Origin matching forged Host is still blocked in production
      expect(
        verifySameOriginRequest(
          new NextRequest("https://evil.example/api/auth/session", {
            method: "POST",
            headers: {
              host: "evil.example",
              origin: "https://evil.example",
            },
          })
        )
      ).toBe(false);

      // Branch preview alias is NOT trusted in production
      expect(
        verifySameOriginRequest(
          new NextRequest("https://nyxie-git-preview.vercel.app/api/auth/session", {
            method: "POST",
            headers: {
              host: "nyxie-git-preview.vercel.app",
              origin: "https://nyxie-git-preview.vercel.app",
            },
          })
        )
      ).toBe(false);

      // Malformed / insecure / userinfo values are ignored
      vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "http://insecure.example");
      expect(
        verifySameOriginRequest(
          new NextRequest("http://insecure.example/api/auth/session", {
            method: "POST",
            headers: {
              host: "insecure.example",
              origin: "http://insecure.example",
            },
          })
        )
      ).toBe(false);

      vi.stubEnv(
        "VERCEL_PROJECT_PRODUCTION_URL",
        "user:pass@nyxie-rho.vercel.app"
      );
      expect(
        verifySameOriginRequest(
          new NextRequest("https://nyxie-rho.vercel.app/api/auth/session", {
            method: "POST",
            headers: {
              host: "nyxie-rho.vercel.app",
              origin: "https://nyxie-rho.vercel.app",
            },
          })
        )
      ).toBe(false);

      // In preview, branch alias IS trusted while production alias is NOT implicitly trusted
      vi.stubEnv("VERCEL_ENV", "preview");
      vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "nyxie-rho.vercel.app");
      expect(
        verifySameOriginRequest(
          new NextRequest("https://nyxie-git-preview.vercel.app/api/auth/session", {
            method: "POST",
            headers: {
              host: "nyxie-git-preview.vercel.app",
              origin: "https://nyxie-git-preview.vercel.app",
            },
          })
        )
      ).toBe(true);
      expect(
        verifySameOriginRequest(
          new NextRequest("https://nyxie-rho.vercel.app/api/auth/session", {
            method: "POST",
            headers: {
              host: "nyxie-rho.vercel.app",
              origin: "https://nyxie-rho.vercel.app",
            },
          })
        )
      ).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  // 4. Web Push SSRF protection (FIX-005)
  it("[SSRF-01] blocks loopback, private, link-local, metadata, IPv6, suffix tricks, and non-allowlisted push hosts", () => {
    const baseKeys = {
      p256dh: Buffer.alloc(65, 4).toString("base64url"),
      auth: Buffer.alloc(16, 7).toString("base64url"),
    };
    const badUrls = [
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://127.0.0.1:8443/internal-hook",
      "https://localhost/hook",
      "https://[::1]/hook",
      "https://169.254.169.254/latest/meta-data/",
      "https://10.0.0.1/internal",
      "https://192.168.1.5/internal",
      "https://evil-fcm.googleapis.com/fcm/send/abc",
      "https://fcm.googleapis.com.evil.example/send",
      "https://example.com/webhook",
    ];
    for (const url of badUrls) {
      expect(isAllowedPushEndpointUrl(url)).toBe(false);
      expect(
        pushSubscribeSchema.safeParse({ endpoint: url, keys: baseKeys }).success
      ).toBe(false);
    }

    expect(
      isAllowedPushEndpointUrl("https://fcm.googleapis.com/fcm/send/device-ok")
    ).toBe(true);
    expect(
      isAllowedPushEndpointUrl(
        "https://updates.push.services.mozilla.com/wpush/v2/abc"
      )
    ).toBe(true);

    expect(isPrivateOrReservedIp("127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("::ffff:127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("169.254.169.254")).toBe(true);
    expect(isPrivateOrReservedIp("fc00::1")).toBe(true);
    expect(isPrivateOrReservedIp("fe80::1")).toBe(true);
    expect(isPrivateOrReservedIp("142.250.190.46")).toBe(false);
  });

  // 5. Crypto, export headers & redaction completeness (FIX-019)
  it("[CRYPTO-01] enforces AES-256-GCM, export Cache-Control: no-store, redaction, and >25 audit log completeness", async () => {
    const key = crypto.randomBytes(32).toString("hex");
    const enc1 = encryptSecret("sk-proj-synthetic-audit-key-1234", key);
    const enc2 = encryptSecret("sk-proj-synthetic-audit-key-1234", key);
    expect(Buffer.from(enc1.keyIv, "hex")).toHaveLength(12);
    expect(enc1.keyIv).not.toBe(enc2.keyIv);
    expect(decryptSecret(enc1, key)).toBe("sk-proj-synthetic-audit-key-1234");

    await saveEncryptedAiConnection(
      USER_A.id,
      {
        provider: "openai",
        modelId: "gpt-6-luna",
        label: "Audit Test",
        apiKey: "sk-proj-synthetic-audit-key-9999",
      },
      key
    );

    // Seed 30 audit logs to verify 25-row cap was removed
    const state = loadHarnessState();
    for (let i = 0; i < 30; i++) {
      state.audit_logs.push({
        id: crypto.randomUUID(),
        user_id: USER_A.id,
        action: `test.event_${i}`,
        entity_type: "test",
        entity_id: null,
        metadata: {},
        ip_hash: null,
        created_at: new Date().toISOString(),
      });
    }
    saveHarnessState(state);

    mockGetAuth.mockResolvedValue(USER_A);
    const exportRes = await exportRoute(
      new NextRequest("http://127.0.0.1:3100/api/export", {
        headers: { host: "127.0.0.1:3100" },
      })
    );
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers.get("cache-control")).toBe(
      "private, no-store, max-age=0"
    );
    expect(exportRes.headers.get("pragma")).toBe("no-cache");
    const bodyText = await exportRes.text();
    expect(bodyText).not.toContain("sk-proj-synthetic-audit-key-9999");
    expect(bodyText).not.toContain("encrypted_key");
    expect(bodyText).not.toContain("key_auth_tag");
    expect(bodyText).toContain("9999");

    const snapshot = await exportUserSnapshot(USER_A.id);
    expect(snapshot.modules.ai_connections).toHaveLength(1);
    expect(snapshot.auditLogs.length).toBeGreaterThanOrEqual(30);
  });

  // 6. Harness session revocation & production environment guard (FIX-020)
  it("[AUTH-01] revokes harness session jti on logout and rejects E2E_LOCAL_HARNESS in production", () => {
    const token = signHarnessSessionToken(USER_A.id);
    expect(verifyHarnessSessionToken(token)).toBe(USER_A.id);
    revokeHarnessSessionToken(token);
    expect(verifyHarnessSessionToken(token)).toBeNull();

    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("E2E_LOCAL_HARNESS", "1");
    expect(isLocalHarnessAllowed()).toBe(false);
  });

  // 7. Finance precision, ISO 4217 digits, atomic transfers, wallet/budget validation & delete guard (FIX-008, FIX-009, FIX-012)
  it("[FIN-01] enforces ISO 4217 minor digits, atomic dual-wallet transfers, reversal, and strict wallet/budget validation", async () => {
    expect(getCurrencyMinorDigits("JPY")).toBe(0);
    expect(getCurrencyMinorDigits("KRW")).toBe(0);
    expect(getCurrencyMinorDigits("VND")).toBe(0);
    expect(getCurrencyMinorDigits("INR")).toBe(2);
    expect(getCurrencyMinorDigits("KWD")).toBe(3);
    expect(parseMajorToMinor("1000", "JPY")).toBe(1000);
    expect(parseMajorToMinor("12.345", "KWD")).toBe(12345);
    expect(minorToDecimalInput(12345, "KWD")).toBe("12.345");
    expect(formatMinorCurrency(1000, "JPY")).toContain("1,000");
    expect(() => parseMajorToMinor("999", "ZZZ")).toThrow();
    expect(addMinor(100, 200)).toBe(300);
    expect(subtractMinor(500, 125)).toBe(375);

    const w1 = await createWallet(USER_A.id, {
      name: "HDFC Bank",
      type: "bank",
      currency: "INR",
      opening_balance_minor: 100000,
    });
    const w2 = await createWallet(USER_A.id, {
      name: "Savings",
      type: "savings",
      currency: "INR",
      opening_balance_minor: 20000,
    });
    const b = await createBudget(USER_A.id, {
      name: "Monthly",
      period_type: "monthly",
      period_start: "2026-12-01",
      period_end: "2026-12-31",
      total_limit_minor: 50000,
      currency: "INR",
      alert_threshold_pct: 80,
    });

    // Dual-wallet transfer deltas
    const deltas = computeTransactionWalletDeltas({
      type: "transfer",
      status: "actual",
      amount_minor: 30000,
      wallet_id: w1.id,
      destination_wallet_id: w2.id,
    });
    expect(deltas.get(w1.id)).toBe(-30000);
    expect(deltas.get(w2.id)).toBe(30000);

    // Same-wallet transfer rejected
    await expect(
      createTransaction(USER_A.id, {
        wallet_id: w1.id,
        destination_wallet_id: w1.id,
        type: "transfer",
        status: "actual",
        amount_minor: 1000,
        currency: "INR",
        category_name: "Transfer",
        payment_method: "bank_transfer",
        merchant_or_title: "Self Transfer",
        notes: "",
        source_module: "manual",
      })
    ).rejects.toThrow(/same wallet/i);

    // Atomic dual-wallet transfer
    const { transaction: xfer } = await createTransaction(USER_A.id, {
      wallet_id: w1.id,
      destination_wallet_id: w2.id,
      type: "transfer",
      status: "actual",
      amount_minor: 30000,
      currency: "INR",
      category_name: "Transfer",
      payment_method: "bank_transfer",
      merchant_or_title: "Move to Savings",
      notes: "",
      source_module: "manual",
    });
    expect((await getWalletById(USER_A.id, w1.id))?.current_balance_minor).toBe(
      70000
    );
    expect((await getWalletById(USER_A.id, w2.id))?.current_balance_minor).toBe(
      50000
    );

    // Deleting a wallet with linked transactions returns 409 Conflict
    await expect(deleteWallet(USER_A.id, w1.id)).rejects.toThrow(/Archive/i);

    // Deleting the transfer atomically reverses both wallets
    await deleteTransaction(USER_A.id, xfer.id);
    expect((await getWalletById(USER_A.id, w1.id))?.current_balance_minor).toBe(
      100000
    );
    expect((await getWalletById(USER_A.id, w2.id))?.current_balance_minor).toBe(
      20000
    );

    // Planned/reserved do not alter budget actuals
    await createTransaction(USER_A.id, {
      wallet_id: w1.id,
      budget_id: b.id,
      type: "expense",
      status: "planned",
      amount_minor: 20000,
      currency: "INR",
      category_name: "Bills",
      payment_method: "upi",
      merchant_or_title: "Planned Bill",
      notes: "",
      source_module: "manual",
      occurred_at: "2026-12-12T10:00:00.000Z",
    });
    const { transaction: actualTx } = await createTransaction(USER_A.id, {
      wallet_id: w1.id,
      budget_id: b.id,
      type: "expense",
      status: "actual",
      amount_minor: 15000,
      currency: "INR",
      category_name: "Food",
      payment_method: "upi",
      merchant_or_title: "Actual Lunch",
      notes: "",
      source_module: "manual",
      occurred_at: "2026-12-15T10:00:00.000Z",
    });
    const snap = computeBudgetSnapshot(b, await listTransactions(USER_A.id));
    expect(snap.actualSpendMinor).toBe(15000);
    expect(snap.plannedMinor).toBe(20000);
    expect(snap.remainingMinor).toBe(35000);

    // Updating transaction to nonexistent wallet_id MUST throw 404 (not silently orphan!)
    await expect(
      updateTransaction(USER_A.id, actualTx.id, {
        wallet_id: "99999999-9999-4999-8999-999999999999",
      })
    ).rejects.toThrow(/not found/i);
  });

  // 8. Ration checkout idempotency ordering & purchased list lock (FIX-006, FIX-007, FIX-009)
  it("[RATION-01] checks idempotency before price history and locks purchased shopping lists", async () => {
    const prod = await createProduct(USER_A.id, {
      name: "Basmati Rice",
      category: "Grains",
      default_unit: "kg",
      default_quantity: 5,
      is_frequent: true,
      notes: "",
      initial_unit_price_minor: 12000,
    });
    const wallet = await createWallet(USER_A.id, {
      name: "Cash",
      type: "cash",
      currency: "INR",
      opening_balance_minor: 100000,
    });
    const list = await createShoppingList(USER_A.id, {
      title: "Month Ration",
      list_type: "monthly_ration",
      is_template: false,
      target_wallet_id: wallet.id,
    });
    const item = await addShoppingListItem(USER_A.id, list.id, {
      product_id: prod.id,
      item_name: "Basmati Rice",
      category: "Grains",
      quantity: 5,
      unit: "kg",
      estimated_unit_price_minor: 12000,
      notes: "",
    });

    // Missing wallet rejected on confirm (404)
    await expect(
      confirmShoppingListPurchase(USER_A.id, list.id, {
        actual_total_minor: 60000,
        wallet_id: "99999999-9999-4999-8999-999999999999",
        currency: "INR",
      })
    ).rejects.toThrow(/wallet was not found/i);

    // Pre-existing transaction with matching idempotencyKey MUST prevent duplicate price history
    const sharedKey = "ration-crash-replay-key";
    await createTransaction(
      USER_A.id,
      {
        wallet_id: wallet.id,
        type: "expense",
        status: "actual",
        amount_minor: 60000,
        currency: "INR",
        category_name: "Groceries & Ration",
        payment_method: "upi",
        merchant_or_title: "Ration: Month Ration",
        notes: "",
        source_module: "ration",
        source_id: list.id,
      },
      sharedKey
    );

    const beforePrices = (await listProducts(USER_A.id)).prices.length;
    const confirmed = await confirmShoppingListPurchase(
      USER_A.id,
      list.id,
      {
        actual_total_minor: 60000,
        wallet_id: wallet.id,
        currency: "INR",
      },
      sharedKey
    );
    const afterPrices = (await listProducts(USER_A.id)).prices.length;
    expect(confirmed.deduplicated).toBe(true);
    expect(afterPrices).toBe(beforePrices);

    // Fresh list normal checkout locks list
    const list2 = await createShoppingList(USER_A.id, {
      title: "Locked List",
      list_type: "weekly",
      is_template: false,
      target_wallet_id: wallet.id,
    });
    const item2 = await addShoppingListItem(USER_A.id, list2.id, {
      item_name: "Milk",
      category: "Dairy",
      quantity: 2,
      unit: "litre",
      estimated_unit_price_minor: 6000,
      notes: "",
    });
    await confirmShoppingListPurchase(USER_A.id, list2.id, {
      actual_total_minor: 12000,
      wallet_id: wallet.id,
      currency: "INR",
    });

    await expect(
      addShoppingListItem(USER_A.id, list2.id, {
        item_name: "Extra",
        category: "Other",
        quantity: 1,
        unit: "piece",
        estimated_unit_price_minor: 100,
        notes: "",
      })
    ).rejects.toThrow(/locked/i);
    await expect(
      updateShoppingListItem(USER_A.id, list2.id, {
        itemId: item2.id,
        quantity: 9,
      })
    ).rejects.toThrow(/locked/i);
    await expect(
      deleteShoppingListItem(USER_A.id, list2.id, item2.id)
    ).rejects.toThrow(/locked/i);
    await expect(deleteShoppingList(USER_A.id, list2.id)).rejects.toThrow(
      /locked/i
    );
    // Unused item reference check
    expect(item.id).toBeTruthy();
  });

  // 9. Nutrition -> Ration lock check (FIX-007)
  it("[NUTR-01] keeps nutrition separate from finance and refuses pushing ingredients into a purchased list", async () => {
    await createMealEntry(USER_A.id, {
      food_name: "Oats",
      meal_slot: "breakfast",
      servings: 1,
      calories: 350,
      protein_g: 12,
      carbs_g: 60,
      fat_g: 6,
      is_estimated: true,
    });
    expect(await listTransactions(USER_A.id)).toHaveLength(0);

    const meal = await createMeal(USER_A.id, {
      title: "Dal Rice",
      meal_slot: "lunch",
      planned_date_local: "2026-12-31",
      notes: "",
      ingredients_json: [{ name: "Toor Dal", quantity: 200, unit: "g" }],
    });
    const list = await createShoppingList(USER_A.id, {
      title: "Already Bought",
      list_type: "weekly",
      is_template: false,
    });
    await confirmShoppingListPurchase(USER_A.id, list.id, {
      actual_total_minor: 10000,
      currency: "INR",
    });

    await expect(
      pushMealIngredientsToShoppingList(USER_A.id, {
        meal_id: meal.id,
        shopping_list_id: list.id,
      })
    ).rejects.toThrow(/locked purchased list/i);
  });

  // 10. AI Preview First default, ALWAYS_CONFIRM_AI_TOOLS, Gemini header auth (FIX-004, FIX-024)
  it("[AI-01] defaults to Preview First, forces confirmation on financial/destructive tools, and sends Gemini key in header", async () => {
    const defaultPrefs = await getAiPreferences(USER_A.id);
    expect(defaultPrefs.auto_apply_mutations).toBe(false);
    expect(ALWAYS_CONFIRM_AI_TOOLS.has("create_transaction")).toBe(true);
    expect(ALWAYS_CONFIRM_AI_TOOLS.has("delete_transaction")).toBe(true);
    expect(
      ALWAYS_CONFIRM_AI_TOOLS.has("confirm_shopping_list_purchase")
    ).toBe(true);

    const paragraph =
      "I wake up at 6:30 AM, exercise for 30 minutes, drink 2 litres of water, work from 9 AM to 6 PM, buy 5 kg rice and 2 litres milk this weekend, spend ₹500 on groceries, and sleep at 10:30 PM.";

    // Default mode (no executionMode passed) MUST remain Preview First
    const defaultTurn = await runAssistantTurn(USER_A.id, paragraph);
    expect(
      defaultTurn.assistantMessage.pending_confirmation.length
    ).toBeGreaterThan(0);
    expect(
      defaultTurn.assistantMessage.pending_confirmation.every(
        (a) => a.status === "pending"
      )
    ).toBe(true);
    expect(await listTransactions(USER_A.id)).toHaveLength(0);

    // Even in explicit "auto" mode, financial mutations MUST remain pending confirmation
    const autoTurn = await runAssistantTurn(USER_A.id, paragraph, {
      executionMode: "auto",
    });
    const txActions = autoTurn.assistantMessage.pending_confirmation.filter(
      (a) => a.toolName === "create_transaction"
    );
    expect(txActions.length).toBeGreaterThan(0);
    expect(txActions.every((a) => a.status === "pending")).toBe(true);
    expect(await listTransactions(USER_A.id)).toHaveLength(0);

    // Undo reverts any non-sensitive auto-applied items cleanly
    const appliedCount = autoTurn.assistantMessage.pending_confirmation.filter(
      (a) => a.status === "confirmed"
    ).length;
    if (appliedCount > 0) {
      const undoRes = await undoAiAction(USER_A.id, {
        messageId: autoTurn.assistantMessage.id,
        actionId: "all",
      });
      expect(undoRes.revertedCount).toBe(appliedCount);
    }

    // Tool-level cross-user rejection
    const pending: PendingConfirmationAction[] = [];
    await expect(
      executeValidatedAiTool(
        USER_A.id,
        "create_transaction",
        { merchant_or_title: "Test", amount_minor: 100, user_id: USER_B.id },
        pending
      )
    ).rejects.toThrow(/Cross-user/i);

    // Verify Gemini API key is passed via x-goog-api-key header, NOT URL query string (FIX-024)
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          models: [{ name: "models/gemini-2.5-flash" }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    await fetchAvailableModelsForApiKey("google", "synthetic-gemini-key");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchSpy.mock.calls[0]!;
    expect(String(calledUrl)).not.toContain("synthetic-gemini-key");
    expect(String(calledUrl)).not.toContain("?key=");
    expect((calledInit?.headers as Record<string, string>)?.["x-goog-api-key"]).toBe(
      "synthetic-gemini-key"
    );
  });

  // 11. Notifications POST Zod validation & Cron strict auth (FIX-013, FIX-021)
  it("[API-01] validates POST /api/notifications bodies and requires CRON_SECRET without leaking reason", async () => {
    mockGetAuth.mockResolvedValue(USER_A);
    const nullRes = await notificationsPostRoute(
      new NextRequest("http://127.0.0.1:3100/api/notifications", {
        method: "POST",
        headers: {
          host: "127.0.0.1:3100",
          origin: "http://127.0.0.1:3100",
          "content-type": "application/json",
        },
        body: "null",
      })
    );
    expect([400, 422]).toContain(nullRes.status);

    process.env.CRON_SECRET = "audit-cron-secret";
    const cronMissing = await cronRoute(
      new NextRequest("http://127.0.0.1:3100/api/cron/notifications", {
        method: "POST",
      })
    );
    expect(cronMissing.status).toBe(401);
    const cronJson = (await cronMissing.json()) as { reason?: string };
    expect(cronJson.reason).toBeUndefined();

    // Missing CRON_SECRET must NOT bypass auth even outside production
    delete process.env.CRON_SECRET;
    const cronNoSecret = await cronRoute(
      new NextRequest("http://127.0.0.1:3100/api/cron/notifications", {
        method: "POST",
      })
    );
    expect([401, 503]).toContain(cronNoSecret.status);
  });

  // 12. Offline queue auth pause, owner binding, quarantine & bounded backoff (FIX-015)
  it("[OFFLINE-01] pauses on 401/403, quarantines ownerless items, blocks cross-user replay, and bounds retries", async () => {
    const items: SyncQueueItem[] = [];
    let nextId = 1;
    const memStore: SyncStoreAdapter = {
      async listAll() {
        return [...items];
      },
      async add(it) {
        const id = nextId++;
        items.push({ ...it, id });
        return id;
      },
      async update(id, patch) {
        const idx = items.findIndex((i) => i.id === id);
        if (idx >= 0) items[idx] = { ...items[idx]!, ...patch };
      },
      async remove(id) {
        const idx = items.findIndex((i) => i.id === id);
        if (idx >= 0) items.splice(idx, 1);
      },
    };

    // Legacy ownerless item must be quarantined
    await memStore.add({
      idempotencyKey: "legacy-v1-key",
      endpoint: "/api/tasks",
      method: "POST",
      payload: { title: "Legacy" },
      entityType: "task",
      title: "Legacy",
      status: "pending",
      retryCount: 0,
      lastError: null,
      createdAt: new Date().toISOString(),
    });
    const qRes = await replayOfflineQueue({
      store: memStore,
      activeUserId: USER_A.id,
      fetchImpl: async () => new Response("{}", { status: 200 }),
    });
    expect(qRes.quarantined).toBe(1);
    expect(items[0]?.status).toBe("quarantined");

    // User A item must NOT replay under User B session
    await enqueueOfflineMutation(
      {
        endpoint: "/api/tasks",
        method: "POST",
        payload: { title: "User A Task" },
        entityType: "task",
        title: "User A Task",
        ownerUserId: USER_A.id,
        idempotencyKey: "user-a-only-key",
      },
      memStore
    );
    const crossFetch = vi.fn(async () => new Response("{}", { status: 200 }));
    await replayOfflineQueue({
      store: memStore,
      activeUserId: USER_B.id,
      fetchImpl: crossFetch,
    });
    expect(crossFetch).not.toHaveBeenCalled();

    // HTTP 401 pauses immediately as auth_required
    const authSummary = await replayOfflineQueue({
      store: memStore,
      activeUserId: USER_A.id,
      fetchImpl: async () => new Response("{}", { status: 401 }),
    });
    expect(authSummary.authRequired).toBe(1);
    expect(items[1]?.status).toBe("auth_required");
    expect(items[1]?.lastError).toMatch(/Sign in required/i);

    // Bounded retries on 500
    await memStore.update(items[1]!.id!, {
      status: "pending",
      retryCount: OFFLINE_MAX_RETRIES - 1,
      nextRetryAtMs: undefined,
    });
    await replayOfflineQueue({
      store: memStore,
      activeUserId: USER_A.id,
      fetchImpl: async () => new Response("{}", { status: 500 }),
    });
    expect(items[1]?.status).toBe("failed");
    expect(items[1]?.retryCount).toBe(OFFLINE_MAX_RETRIES);
  });

  // 13. Goals completion recalculation (FIX-030)
  it("[GOAL-01] recalculates goal status back to active when progress drops below target", async () => {
    const goal = await createGoal(USER_A.id, {
      title: "Savings",
      description: "",
      category: "financial",
      target_value: 100,
      current_value: 100,
      unit_label: "%",
    });
    expect(goal.status).toBe("completed");
    const lowered = await updateGoalProgress(USER_A.id, goal.id, {
      current_value: 40,
    });
    expect(lowered.status).toBe("active");
  });

  // 14. Distributed rate limit store (Upstash Lua mock), fail-closed 503, and trusted IP (FIX-014)
  it("[RATE-01] supports Upstash atomic Lua store, fails closed on backend error, and reads trusted IP headers", async () => {
    expect(checkRateLimit("k", 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit("k", 2, 60_000).allowed).toBe(true);
    const blocked = checkRateLimit("k", 2, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);

    const upstash = createUpstashRateLimitStore(
      "https://upstash.example/",
      "synthetic-token",
      async (url, init) => {
        expect(url).toBe("https://upstash.example");
        const payload = JSON.parse(String(init?.body)) as string[];
        expect(payload[0]).toBe("EVAL");
        expect(payload[2]).toBe("1");
        expect(payload[3]).toMatch(/^rl:[0-9a-f]{64}$/);
        expect(payload[4]).toBe("60000");
        return new Response(JSON.stringify({ result: [3, 45_000] }), { status: 200 });
      }
    );
    const upRes = await upstash.hit("rl-test", 2, 60_000);
    expect(upRes.allowed).toBe(false);
    expect(upRes.retryAfterSeconds).toBe(45);

    // Backend error fails closed (unavailable=true)
    setRateLimitStoreForTest({
      async hit() {
        throw new Error("Redis down");
      },
    });
    const failedClosed = await checkRateLimitAsync("rl-fail", 10, 60_000);
    expect(failedClosed.allowed).toBe(false);
    expect(failedClosed.unavailable).toBe(true);

    // Trusted IP prefers cf-connecting-ip and rightmost proxy hop (never spoofable first x-forwarded-for hop)
    expect(
      getTrustedClientIp({
        headers: new Headers({
          "x-forwarded-for": "spoofed.1.2.3, 203.0.113.10",
          "cf-connecting-ip": "198.51.100.7",
        }),
      })
    ).toBe("198.51.100.7");
    expect(
      getTrustedClientIp({
        headers: new Headers({
          "x-forwarded-for": "spoofed.1.2.3, 203.0.113.10",
        }),
      })
    ).toBe("203.0.113.10");
  });
});
