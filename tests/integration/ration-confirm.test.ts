// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetHarnessState } from "@/services/database/harness";
import { createWallet, listTransactions } from "@/modules/finance/service";
import {
  addShoppingListItem,
  createShoppingList,
} from "@/modules/ration/service";

const mockGetAuth = vi.fn();
vi.mock("@/services/auth/session", () => ({
  getAuthenticatedUser: () => mockGetAuth(),
  LOCAL_SESSION_COOKIE: "lifeos_local_session",
}));

import { POST as confirmRoute } from "@/app/api/ration/lists/[id]/confirm/route";
import {
  DELETE as deleteListRoute,
  GET as getListRoute,
} from "@/app/api/ration/lists/[id]/route";

describe("POST /api/ration/lists/[id]/confirm integration", () => {
  const userA = {
    id: "aaaa3333-3333-4333-8333-333333333333",
    email: "a@test.com",
    emailVerified: true,
  };
  const userB = {
    id: "bbbb4444-4444-4444-8444-444444444444",
    email: "b@test.com",
    emailVerified: true,
  };

  beforeEach(() => {
    resetHarnessState();
    mockGetAuth.mockReset();
  });

  it("confirms purchase once and blocks User B from confirming User A's list", async () => {
    const wallet = await createWallet(userA.id, {
      name: "Primary",
      type: "bank",
      currency: "INR",
      opening_balance_minor: 500000,
    });
    const list = await createShoppingList(userA.id, {
      title: "Weekly Market",
      list_type: "weekly",
      is_template: false,
      target_wallet_id: wallet.id,
    });
    await addShoppingListItem(userA.id, list.id, {
      item_name: "Milk",
      category: "Dairy",
      quantity: 2,
      unit: "litre",
      estimated_unit_price_minor: 6500,
      notes: "",
    });

    // User B attempt -> 404
    mockGetAuth.mockResolvedValue(userB);
    const resB = await confirmRoute(
      new NextRequest(
        `http://localhost:3000/api/ration/lists/${list.id}/confirm`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "idempotency-key": "k-b",
          },
          body: JSON.stringify({
            actual_total_minor: 13000,
            currency: "INR",
          }),
        }
      ),
      { params: Promise.resolve({ id: list.id }) }
    );
    expect(resB.status).toBe(404);

    // User A confirms -> 201, retry -> 200, single transaction
    mockGetAuth.mockResolvedValue(userA);
    const reqInit = {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "idempotency-key": "k-a-1",
      },
      body: JSON.stringify({
        actual_total_minor: 14000,
        wallet_id: wallet.id,
        currency: "INR",
      }),
    };
    const r1 = await confirmRoute(
      new NextRequest(
        `http://localhost:3000/api/ration/lists/${list.id}/confirm`,
        reqInit
      ),
      { params: Promise.resolve({ id: list.id }) }
    );
    const r2 = await confirmRoute(
      new NextRequest(
        `http://localhost:3000/api/ration/lists/${list.id}/confirm`,
        reqInit
      ),
      { params: Promise.resolve({ id: list.id }) }
    );

    expect(r1.status).toBe(201);
    expect(r2.status).toBe(200);
    expect(await listTransactions(userA.id)).toHaveLength(1);
  });

  it("deletes a shopping list and its items for owner only", async () => {
    const list = await createShoppingList(userA.id, {
      title: "Disposable Grocery List",
      list_type: "custom",
      is_template: false,
    });
    await addShoppingListItem(userA.id, list.id, {
      item_name: "Tea",
      category: "Beverages",
      quantity: 1,
      unit: "packet",
      estimated_unit_price_minor: 12000,
      notes: "",
    });

    // User B cannot delete User A's list
    mockGetAuth.mockResolvedValue(userB);
    const resB = await deleteListRoute(
      new NextRequest(`http://localhost:3000/api/ration/lists/${list.id}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: list.id }) }
    );
    expect(resB.status).toBe(404);

    // User A deletes list -> 200, subsequent GET -> 404
    mockGetAuth.mockResolvedValue(userA);
    const resA = await deleteListRoute(
      new NextRequest(`http://localhost:3000/api/ration/lists/${list.id}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: list.id }) }
    );
    expect(resA.status).toBe(200);
    expect(((await resA.json()) as { deleted: boolean }).deleted).toBe(true);

    const afterGet = await getListRoute(
      new NextRequest(`http://localhost:3000/api/ration/lists/${list.id}`),
      { params: Promise.resolve({ id: list.id }) }
    );
    expect(afterGet.status).toBe(404);
  });
});
