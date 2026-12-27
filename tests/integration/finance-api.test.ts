// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetHarnessState } from "@/services/database/harness";

const mockGetAuth = vi.fn();
vi.mock("@/services/auth/session", () => ({
  getAuthenticatedUser: () => mockGetAuth(),
  LOCAL_SESSION_COOKIE: "lifeos_local_session",
}));

import { GET as getTransactions, POST as postTransaction } from "@/app/api/finance/transactions/route";
import {
  DELETE as deleteTxRoute,
  PATCH as patchTxRoute,
} from "@/app/api/finance/transactions/[id]/route";

describe("Finance API Route Handlers integration", () => {
  const userA = { id: "aaaa1111-1111-4111-8111-111111111111", email: "a@test.com", emailVerified: true };
  const userB = { id: "bbbb2222-2222-4222-8222-222222222222", email: "b@test.com", emailVerified: true };

  beforeEach(() => {
    resetHarnessState();
    mockGetAuth.mockReset();
  });

  it("rejects unauthenticated requests with 401 and invalid payloads with 422", async () => {
    mockGetAuth.mockResolvedValue(null);
    const resUnauth = await getTransactions(
      new NextRequest("http://localhost:3000/api/finance/transactions")
    );
    expect(resUnauth.status).toBe(401);

    mockGetAuth.mockResolvedValue(userA);
    const resInvalid = await postTransaction(
      new NextRequest("http://localhost:3000/api/finance/transactions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: "expense", amount_minor: -50, merchant_or_title: "" }),
      })
    );
    expect(resInvalid.status).toBe(422);
  });

  it("deduplicates Idempotency-Key and blocks User B from mutating User A rows", async () => {
    mockGetAuth.mockResolvedValue(userA);
    const key = "tx-key-001";
    const body = JSON.stringify({
      type: "expense",
      status: "actual",
      amount_minor: 45000,
      currency: "INR",
      merchant_or_title: "Weekly Groceries",
      category_name: "Groceries",
      payment_method: "upi",
      notes: "",
    });

    const res1 = await postTransaction(
      new NextRequest("http://localhost:3000/api/finance/transactions", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": key,
        },
        body,
      })
    );
    expect(res1.status).toBe(201);
    const json1 = (await res1.json()) as { transaction: { id: string } };

    const res2 = await postTransaction(
      new NextRequest("http://localhost:3000/api/finance/transactions", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": key,
        },
        body,
      })
    );
    expect(res2.status).toBe(200);
    const json2 = (await res2.json()) as {
      transaction: { id: string };
      deduplicated: boolean;
    };
    expect(json2.deduplicated).toBe(true);
    expect(json2.transaction.id).toBe(json1.transaction.id);

    // Switch to User B and attempt PATCH/DELETE on User A's transaction
    mockGetAuth.mockResolvedValue(userB);
    const resPatchB = await patchTxRoute(
      new NextRequest(
        `http://localhost:3000/api/finance/transactions/${json1.transaction.id}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ amount_minor: 100 }),
        }
      ),
      { params: Promise.resolve({ id: json1.transaction.id }) }
    );
    expect(resPatchB.status).toBe(404);

    const resDeleteB = await deleteTxRoute(
      new NextRequest(
        `http://localhost:3000/api/finance/transactions/${json1.transaction.id}`,
        { method: "DELETE" }
      ),
      { params: Promise.resolve({ id: json1.transaction.id }) }
    );
    expect(resDeleteB.status).toBe(404);
  });
});
