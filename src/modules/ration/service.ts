import crypto from "node:crypto";
import { isFirebaseConfigured, isLocalHarnessAllowed } from "@/lib/env";
import { getAdminDb } from "@/lib/firebase/admin";
import {
  idempotencyDoc,
  runIdempotentCreate,
  userCollection,
} from "@/lib/firebase/firestore";
import { addMinor } from "@/lib/money";
import { recordAuditLog } from "@/lib/security/audit";
import { AppHttpError, sanitizePlainText } from "@/lib/security/sanitize";
import type {
  BudgetRow,
  TransactionRow,
  WalletRow,
} from "@/modules/finance/types";
import {
  getHarnessCollection,
  mutateHarnessCollection,
  mutateHarnessState,
} from "@/services/database/harness";
import type {
  ProductPriceRow,
  ProductRow,
  RationUnit,
  ShoppingItemStatus,
  ShoppingListItemRow,
  ShoppingListRow,
  ShoppingListType,
} from "./types";
import { computeShoppingListTotals } from "./units";

export async function listProducts(userId: string): Promise<{
  products: ProductRow[];
  prices: ProductPriceRow[];
}> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const [pSnap, prSnap] = await Promise.all([
      userCollection(db, userId, "products").orderBy("name", "asc").get(),
      userCollection(db, userId, "product_prices")
        .orderBy("observed_at", "desc")
        .get(),
    ]);
    return {
      products: pSnap.docs.map((d) => d.data()) as ProductRow[],
      prices: prSnap.docs.map((d) => d.data()) as ProductPriceRow[],
    };
  }

  if (!isLocalHarnessAllowed()) return { products: [], prices: [] };
  return {
    products: getHarnessCollection<ProductRow>("products", userId).sort((a, b) =>
      a.name.localeCompare(b.name)
    ),
    prices: getHarnessCollection<ProductPriceRow>("product_prices", userId).sort(
      (a, b) => b.observed_at.localeCompare(a.observed_at)
    ),
  };
}

export async function createProduct(
  userId: string,
  input: {
    name: string;
    category: string;
    default_unit: RationUnit;
    custom_unit_label?: string | null;
    default_quantity: number;
    is_frequent: boolean;
    notes: string;
    initial_unit_price_minor?: number;
    store_name?: string;
  },
  idempotencyKey?: string | null
): Promise<ProductRow> {
  const now = new Date().toISOString();
  const cleanName = sanitizePlainText(input.name, 120);

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);

    const { row, deduplicated } = await runIdempotentCreate<ProductRow>(db, {
      userId,
      collectionName: "products",
      idempotencyKey,
      buildRow: (docId) => ({
        id: docId,
        user_id: userId,
        name: cleanName,
        category: sanitizePlainText(input.category, 60),
        default_unit: input.default_unit,
        custom_unit_label: input.custom_unit_label ?? null,
        default_quantity: input.default_quantity,
        is_frequent: input.is_frequent,
        notes: sanitizePlainText(input.notes, 500),
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      }),
    });

    if (!deduplicated && input.initial_unit_price_minor !== undefined) {
      await recordProductPrice(userId, row.id, {
        unit_price_minor: input.initial_unit_price_minor,
        unit: row.default_unit,
        quantity_basis: 1,
        store_name: input.store_name ?? "",
      });
    }
    return row;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const product = mutateHarnessCollection<ProductRow>(
    "products",
    userId,
    (allRows, userRows) => {
      if (idempotencyKey) {
        const dup = userRows.find((r) => r.idempotency_key === idempotencyKey);
        if (dup) return { nextRows: allRows, result: dup };
      }
      const row: ProductRow = {
        id: crypto.randomUUID(),
        user_id: userId,
        name: cleanName,
        category: sanitizePlainText(input.category, 60),
        default_unit: input.default_unit,
        custom_unit_label: input.custom_unit_label ?? null,
        default_quantity: input.default_quantity,
        is_frequent: input.is_frequent,
        notes: sanitizePlainText(input.notes, 500),
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      };
      return { nextRows: [...allRows, row], result: row };
    }
  ) as ProductRow;

  if (input.initial_unit_price_minor !== undefined) {
    await recordProductPrice(userId, product.id, {
      unit_price_minor: input.initial_unit_price_minor,
      unit: product.default_unit,
      quantity_basis: 1,
      store_name: input.store_name ?? "",
    });
  }

  return product;
}

export async function recordProductPrice(
  userId: string,
  productId: string,
  input: {
    unit_price_minor: number;
    unit: string;
    quantity_basis: number;
    store_name: string;
  }
): Promise<ProductPriceRow> {
  const now = new Date().toISOString();

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const prodSnap = await userCollection(db, userId, "products")
      .doc(productId)
      .get();
    if (!prodSnap.exists) {
      throw new AppHttpError("Product not found", 404, "NOT_FOUND");
    }
    const ref = userCollection(db, userId, "product_prices").doc();
    const row: ProductPriceRow = {
      id: ref.id,
      user_id: userId,
      product_id: productId,
      unit_price_minor: input.unit_price_minor,
      unit: input.unit,
      quantity_basis: input.quantity_basis,
      store_name: sanitizePlainText(input.store_name, 80),
      observed_at: now,
      created_at: now,
    };
    await ref.set(row);
    return row;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const ownsProduct = getHarnessCollection<ProductRow>("products", userId).some(
    (p) => p.id === productId
  );
  if (!ownsProduct) throw new AppHttpError("Product not found", 404, "NOT_FOUND");

  return mutateHarnessCollection<ProductPriceRow>(
    "product_prices",
    userId,
    (allRows) => {
      const row: ProductPriceRow = {
        id: crypto.randomUUID(),
        user_id: userId,
        product_id: productId,
        unit_price_minor: input.unit_price_minor,
        unit: input.unit,
        quantity_basis: input.quantity_basis,
        store_name: sanitizePlainText(input.store_name, 80),
        observed_at: now,
        created_at: now,
      };
      return { nextRows: [...allRows, row], result: row };
    }
  ) as ProductPriceRow;
}

export async function getProductById(
  userId: string,
  productId: string
): Promise<ProductRow | null> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const snap = await userCollection(db, userId, "products")
      .doc(productId)
      .get();
    return snap.exists ? (snap.data() as ProductRow) : null;
  }
  if (!isLocalHarnessAllowed()) return null;
  return (
    getHarnessCollection<ProductRow>("products", userId).find(
      (p) => p.id === productId
    ) ?? null
  );
}

export async function updateProduct(
  userId: string,
  productId: string,
  patch: Partial<{
    name: string;
    category: string;
    default_unit: RationUnit;
    custom_unit_label: string | null;
    default_quantity: number;
    is_frequent: boolean;
    notes: string;
  }>
): Promise<ProductRow> {
  const now = new Date().toISOString();
  const sanitizedPatch: Partial<ProductRow> = {
    ...patch,
    ...(patch.name !== undefined ? { name: sanitizePlainText(patch.name, 120) } : {}),
    ...(patch.category !== undefined
      ? { category: sanitizePlainText(patch.category, 60) }
      : {}),
    ...(patch.notes !== undefined
      ? { notes: sanitizePlainText(patch.notes, 500) }
      : {}),
  };

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const ref = userCollection(db, userId, "products").doc(productId);
    const snap = await ref.get();
    if (!snap.exists) throw new AppHttpError("Product not found", 404, "NOT_FOUND");
    const next: ProductRow = {
      ...(snap.data() as ProductRow),
      ...sanitizedPatch,
      updated_at: now,
    };
    await ref.set(next);
    return next;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const updated = mutateHarnessCollection<ProductRow>(
    "products",
    userId,
    (allRows) => {
      let found: ProductRow | null = null;
      const nextRows = allRows.map((p) => {
        if (p.id === productId && p.user_id === userId) {
          found = { ...p, ...sanitizedPatch, updated_at: now };
          return found;
        }
        return p;
      });
      return { nextRows, result: found };
    }
  ) as ProductRow | null;
  if (!updated) throw new AppHttpError("Product not found", 404, "NOT_FOUND");
  return updated;
}

export async function deleteProduct(
  userId: string,
  productId: string
): Promise<void> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const ref = userCollection(db, userId, "products").doc(productId);
    const snap = await ref.get();
    if (!snap.exists) throw new AppHttpError("Product not found", 404, "NOT_FOUND");
    const pricesSnap = await userCollection(db, userId, "product_prices")
      .where("product_id", "==", productId)
      .get();
    const batch = db.batch();
    pricesSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(ref);
    await batch.commit();
    return;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const removed = mutateHarnessCollection<ProductRow>(
    "products",
    userId,
    (allRows) => {
      const exists = allRows.some(
        (p) => p.id === productId && p.user_id === userId
      );
      if (!exists) return { nextRows: allRows, result: false };
      return {
        nextRows: allRows.filter((p) => !(p.id === productId && p.user_id === userId)),
        result: true,
      };
    }
  ) as boolean;
  if (!removed) throw new AppHttpError("Product not found", 404, "NOT_FOUND");
  mutateHarnessCollection<ProductPriceRow>(
    "product_prices",
    userId,
    (allRows) => ({
      nextRows: allRows.filter(
        (pr) => !(pr.product_id === productId && pr.user_id === userId)
      ),
      result: true,
    })
  );
}

export async function listShoppingLists(userId: string): Promise<{
  lists: ShoppingListRow[];
  itemsByList: Record<string, ShoppingListItemRow[]>;
}> {
  let lists: ShoppingListRow[];
  let items: ShoppingListItemRow[];

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const [lSnap, iSnap] = await Promise.all([
      userCollection(db, userId, "shopping_lists")
        .orderBy("created_at", "desc")
        .get(),
      userCollection(db, userId, "shopping_list_items").get(),
    ]);
    lists = lSnap.docs.map((d) => d.data()) as ShoppingListRow[];
    items = iSnap.docs.map((d) => d.data()) as ShoppingListItemRow[];
  } else if (isLocalHarnessAllowed()) {
    lists = getHarnessCollection<ShoppingListRow>("shopping_lists", userId).sort(
      (a, b) => b.created_at.localeCompare(a.created_at)
    );
    items = getHarnessCollection<ShoppingListItemRow>(
      "shopping_list_items",
      userId
    );
  } else {
    lists = [];
    items = [];
  }

  const itemsByList: Record<string, ShoppingListItemRow[]> = {};
  for (const item of items) {
    itemsByList[item.shopping_list_id] = [
      ...(itemsByList[item.shopping_list_id] ?? []),
      item,
    ];
  }

  return { lists, itemsByList };
}

export async function getShoppingListDetail(
  userId: string,
  listId: string
): Promise<{ list: ShoppingListRow; items: ShoppingListItemRow[] } | null> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const [lSnap, iSnap] = await Promise.all([
      userCollection(db, userId, "shopping_lists").doc(listId).get(),
      userCollection(db, userId, "shopping_list_items")
        .where("shopping_list_id", "==", listId)
        .get(),
    ]);
    if (!lSnap.exists) return null;
    const items = (iSnap.docs.map((d) => d.data()) as ShoppingListItemRow[]).sort(
      (a, b) => a.created_at.localeCompare(b.created_at)
    );
    return {
      list: lSnap.data() as ShoppingListRow,
      items,
    };
  }

  if (!isLocalHarnessAllowed()) return null;
  const list = getHarnessCollection<ShoppingListRow>(
    "shopping_lists",
    userId
  ).find((l) => l.id === listId);
  if (!list) return null;
  const items = getHarnessCollection<ShoppingListItemRow>(
    "shopping_list_items",
    userId
  ).filter((i) => i.shopping_list_id === listId);
  return { list, items };
}

async function recalculateListEstimate(
  userId: string,
  listId: string
): Promise<void> {
  const detail = await getShoppingListDetail(userId, listId);
  if (!detail) return;
  const totals = computeShoppingListTotals(detail.items);
  const now = new Date().toISOString();

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) return;
    await userCollection(db, userId, "shopping_lists").doc(listId).update({
      estimated_total_minor: totals.estimatedTotalMinor,
      updated_at: now,
    });
    return;
  }

  if (!isLocalHarnessAllowed()) return;
  mutateHarnessCollection<ShoppingListRow>(
    "shopping_lists",
    userId,
    (allRows) => ({
      nextRows: allRows.map((l) =>
        l.id === listId && l.user_id === userId
          ? {
              ...l,
              estimated_total_minor: totals.estimatedTotalMinor,
              updated_at: now,
            }
          : l
      ),
      result: true,
    })
  );
}

export async function createShoppingList(
  userId: string,
  input: {
    title: string;
    list_type: ShoppingListType;
    is_template: boolean;
    target_budget_id?: string | null;
    target_wallet_id?: string | null;
    clone_from_list_id?: string;
  },
  idempotencyKey?: string | null
): Promise<ShoppingListRow> {
  const now = new Date().toISOString();
  const cleanTitle = sanitizePlainText(input.title, 120);
  let created: ShoppingListRow;

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const { row } = await runIdempotentCreate<ShoppingListRow>(db, {
      userId,
      collectionName: "shopping_lists",
      idempotencyKey,
      buildRow: (docId) => ({
        id: docId,
        user_id: userId,
        title: cleanTitle,
        list_type: input.list_type,
        is_template: input.is_template,
        status: input.is_template ? "draft" : "active",
        target_budget_id: input.target_budget_id ?? null,
        target_wallet_id: input.target_wallet_id ?? null,
        estimated_total_minor: 0,
        actual_total_minor: 0,
        linked_transaction_id: null,
        confirmed_at: null,
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      }),
    });
    created = row;
  } else if (isLocalHarnessAllowed()) {
    created = mutateHarnessCollection<ShoppingListRow>(
      "shopping_lists",
      userId,
      (allRows, userRows) => {
        if (idempotencyKey) {
          const dup = userRows.find(
            (r) => r.idempotency_key === idempotencyKey
          );
          if (dup) return { nextRows: allRows, result: dup };
        }
        const row: ShoppingListRow = {
          id: crypto.randomUUID(),
          user_id: userId,
          title: cleanTitle,
          list_type: input.list_type,
          is_template: input.is_template,
          status: input.is_template ? "draft" : "active",
          target_budget_id: input.target_budget_id ?? null,
          target_wallet_id: input.target_wallet_id ?? null,
          estimated_total_minor: 0,
          actual_total_minor: 0,
          linked_transaction_id: null,
          confirmed_at: null,
          idempotency_key: idempotencyKey ?? null,
          created_at: now,
          updated_at: now,
        };
        return { nextRows: [...allRows, row], result: row };
      }
    ) as ShoppingListRow;
  } else {
    throw new AppHttpError("Database unavailable", 503);
  }

  if (input.clone_from_list_id) {
    const source = await getShoppingListDetail(
      userId,
      input.clone_from_list_id
    );
    if (source) {
      for (const item of source.items) {
        await addShoppingListItem(userId, created.id, {
          product_id: item.product_id,
          item_name: item.item_name,
          category: item.category,
          quantity: item.quantity,
          unit: item.unit,
          estimated_unit_price_minor: item.estimated_unit_price_minor,
          notes: item.notes,
        });
      }
    }
  }

  return created;
}

export async function deleteShoppingList(
  userId: string,
  listId: string
): Promise<void> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);

    const listRef = userCollection(db, userId, "shopping_lists").doc(listId);
    const listSnap = await listRef.get();
    if (!listSnap.exists) {
      throw new AppHttpError("Shopping list not found.", 404, "NOT_FOUND");
    }
    const existingList = listSnap.data() as ShoppingListRow;
    if (existingList.status === "purchased") {
      throw new AppHttpError(
        "Purchased shopping lists are locked and cannot be deleted while linked to an expense.",
        409,
        "LIST_LOCKED"
      );
    }

    const itemsSnap = await userCollection(db, userId, "shopping_list_items")
      .where("shopping_list_id", "==", listId)
      .get();

    // Commit in chunks to stay safely below Firestore's 500-op batch ceiling
    const refsToDelete = [...itemsSnap.docs.map((d) => d.ref), listRef];
    for (let i = 0; i < refsToDelete.length; i += 450) {
      const batch = db.batch();
      for (const ref of refsToDelete.slice(i, i + 450)) {
        batch.delete(ref);
      }
      await batch.commit();
    }

    await recordAuditLog({
      userId,
      action: "ration.list_deleted",
      entityType: "shopping_list",
      entityId: listId,
    });
    return;
  }

  if (!isLocalHarnessAllowed()) {
    throw new AppHttpError("Database unavailable", 503);
  }

  mutateHarnessState((state) => {
    const lists = (state.collections.shopping_lists ??
      []) as unknown as ShoppingListRow[];
    const target = lists.find((l) => l.id === listId && l.user_id === userId);
    if (!target) {
      throw new AppHttpError("Shopping list not found.", 404, "NOT_FOUND");
    }
    if (target.status === "purchased") {
      throw new AppHttpError(
        "Purchased shopping lists are locked and cannot be deleted while linked to an expense.",
        409,
        "LIST_LOCKED"
      );
    }
    state.collections.shopping_lists = lists.filter(
      (l) => !(l.id === listId && l.user_id === userId)
    ) as unknown as Array<Record<string, unknown>>;
    const items = (state.collections.shopping_list_items ??
      []) as unknown as ShoppingListItemRow[];
    state.collections.shopping_list_items = items.filter(
      (item) => !(item.shopping_list_id === listId && item.user_id === userId)
    ) as unknown as Array<Record<string, unknown>>;
  });

  await recordAuditLog({
    userId,
    action: "ration.list_deleted",
    entityType: "shopping_list",
    entityId: listId,
  });
}

export async function addShoppingListItem(
  userId: string,
  listId: string,
  input: {
    product_id?: string | null;
    item_name: string;
    category: string;
    quantity: number;
    unit: RationUnit;
    estimated_unit_price_minor: number;
    notes: string;
  },
  idempotencyKey?: string | null
): Promise<ShoppingListItemRow> {
  const detail = await getShoppingListDetail(userId, listId);
  if (!detail) {
    throw new AppHttpError("Shopping list not found.", 404, "NOT_FOUND");
  }
  if (detail.list.status === "purchased") {
    throw new AppHttpError(
      "Purchased shopping lists are locked. Create a new list instead.",
      409,
      "LIST_LOCKED"
    );
  }

  const now = new Date().toISOString();
  const cleanName = sanitizePlainText(input.item_name, 120);
  let item: ShoppingListItemRow;

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const { row } = await runIdempotentCreate<ShoppingListItemRow>(db, {
      userId,
      collectionName: "shopping_list_items",
      idempotencyKey,
      buildRow: (docId) => ({
        id: docId,
        user_id: userId,
        shopping_list_id: listId,
        product_id: input.product_id ?? null,
        item_name: cleanName,
        category: sanitizePlainText(input.category, 60),
        quantity: input.quantity,
        unit: input.unit,
        estimated_unit_price_minor: input.estimated_unit_price_minor,
        actual_unit_price_minor: null,
        status: "planned",
        notes: sanitizePlainText(input.notes, 500),
        idempotency_key: idempotencyKey ?? null,
        created_at: now,
        updated_at: now,
      }),
    });
    item = row;
  } else if (isLocalHarnessAllowed()) {
    item = mutateHarnessCollection<ShoppingListItemRow>(
      "shopping_list_items",
      userId,
      (allRows, userRows) => {
        if (idempotencyKey) {
          const dup = userRows.find(
            (r) => r.idempotency_key === idempotencyKey
          );
          if (dup) return { nextRows: allRows, result: dup };
        }
        const row: ShoppingListItemRow = {
          id: crypto.randomUUID(),
          user_id: userId,
          shopping_list_id: listId,
          product_id: input.product_id ?? null,
          item_name: cleanName,
          category: sanitizePlainText(input.category, 60),
          quantity: input.quantity,
          unit: input.unit,
          estimated_unit_price_minor: input.estimated_unit_price_minor,
          actual_unit_price_minor: null,
          status: "planned",
          notes: sanitizePlainText(input.notes, 500),
          idempotency_key: idempotencyKey ?? null,
          created_at: now,
          updated_at: now,
        };
        return { nextRows: [...allRows, row], result: row };
      }
    ) as ShoppingListItemRow;
  } else {
    throw new AppHttpError("Database unavailable", 503);
  }

  await recalculateListEstimate(userId, listId);
  return item;
}

export async function updateShoppingListItem(
  userId: string,
  listId: string,
  patch: {
    itemId: string;
    status?: ShoppingItemStatus;
    quantity?: number;
    estimated_unit_price_minor?: number;
    actual_unit_price_minor?: number | null;
  }
): Promise<ShoppingListItemRow> {
  const now = new Date().toISOString();

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const listSnap = await userCollection(db, userId, "shopping_lists")
      .doc(listId)
      .get();
    if (!listSnap.exists) {
      throw new AppHttpError("Shopping list not found.", 404, "NOT_FOUND");
    }
    if ((listSnap.data() as ShoppingListRow).status === "purchased") {
      throw new AppHttpError(
        "Purchased shopping lists are locked and cannot be edited.",
        409,
        "LIST_LOCKED"
      );
    }
    const ref = userCollection(db, userId, "shopping_list_items").doc(
      patch.itemId
    );
    const snap = await ref.get();
    if (!snap.exists) throw new AppHttpError("Item not found", 404, "NOT_FOUND");
    const cur = snap.data() as ShoppingListItemRow;
    if (cur.shopping_list_id !== listId) {
      throw new AppHttpError("Item not found", 404, "NOT_FOUND");
    }
    const next: ShoppingListItemRow = {
      ...cur,
      status: patch.status ?? cur.status,
      quantity: patch.quantity ?? cur.quantity,
      estimated_unit_price_minor:
        patch.estimated_unit_price_minor ?? cur.estimated_unit_price_minor,
      actual_unit_price_minor:
        patch.actual_unit_price_minor !== undefined
          ? patch.actual_unit_price_minor
          : cur.actual_unit_price_minor,
      updated_at: now,
    };
    await ref.set(next);
    await recalculateListEstimate(userId, listId);
    return next;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const existingDetail = await getShoppingListDetail(userId, listId);
  if (!existingDetail) {
    throw new AppHttpError("Shopping list not found.", 404, "NOT_FOUND");
  }
  if (existingDetail.list.status === "purchased") {
    throw new AppHttpError(
      "Purchased shopping lists are locked and cannot be edited.",
      409,
      "LIST_LOCKED"
    );
  }
  const updated = mutateHarnessCollection<ShoppingListItemRow>(
    "shopping_list_items",
    userId,
    (allRows) => {
      let found: ShoppingListItemRow | null = null;
      const nextRows = allRows.map((i) => {
        if (
          i.id === patch.itemId &&
          i.shopping_list_id === listId &&
          i.user_id === userId
        ) {
          found = {
            ...i,
            status: patch.status ?? i.status,
            quantity: patch.quantity ?? i.quantity,
            estimated_unit_price_minor:
              patch.estimated_unit_price_minor ?? i.estimated_unit_price_minor,
            actual_unit_price_minor:
              patch.actual_unit_price_minor !== undefined
                ? patch.actual_unit_price_minor
                : i.actual_unit_price_minor,
            updated_at: now,
          };
          return found;
        }
        return i;
      });
      return { nextRows, result: found };
    }
  ) as ShoppingListItemRow | null;

  if (!updated) throw new AppHttpError("Item not found", 404, "NOT_FOUND");
  await recalculateListEstimate(userId, listId);
  return updated;
}

export async function getShoppingListItemById(
  userId: string,
  listId: string,
  itemId: string
): Promise<ShoppingListItemRow | null> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const snap = await userCollection(db, userId, "shopping_list_items")
      .doc(itemId)
      .get();
    if (!snap.exists) return null;
    const row = snap.data() as ShoppingListItemRow;
    return row.shopping_list_id === listId ? row : null;
  }
  if (!isLocalHarnessAllowed()) return null;
  return (
    getHarnessCollection<ShoppingListItemRow>(
      "shopping_list_items",
      userId
    ).find((i) => i.id === itemId && i.shopping_list_id === listId) ?? null
  );
}

export async function deleteShoppingListItem(
  userId: string,
  listId: string,
  itemId: string
): Promise<void> {
  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);
    const listSnap = await userCollection(db, userId, "shopping_lists")
      .doc(listId)
      .get();
    if (!listSnap.exists) {
      throw new AppHttpError("Shopping list not found.", 404, "NOT_FOUND");
    }
    if ((listSnap.data() as ShoppingListRow).status === "purchased") {
      throw new AppHttpError(
        "Purchased shopping lists are locked and items cannot be removed.",
        409,
        "LIST_LOCKED"
      );
    }
    const ref = userCollection(db, userId, "shopping_list_items").doc(itemId);
    const snap = await ref.get();
    if (!snap.exists) throw new AppHttpError("Item not found", 404, "NOT_FOUND");
    const cur = snap.data() as ShoppingListItemRow;
    if (cur.shopping_list_id !== listId) {
      throw new AppHttpError("Item not found", 404, "NOT_FOUND");
    }
    await ref.delete();
    await recalculateListEstimate(userId, listId);
    return;
  }

  if (!isLocalHarnessAllowed()) throw new AppHttpError("Database unavailable", 503);
  const existingDetail = await getShoppingListDetail(userId, listId);
  if (!existingDetail) {
    throw new AppHttpError("Shopping list not found.", 404, "NOT_FOUND");
  }
  if (existingDetail.list.status === "purchased") {
    throw new AppHttpError(
      "Purchased shopping lists are locked and items cannot be removed.",
      409,
      "LIST_LOCKED"
    );
  }
  const removed = mutateHarnessCollection<ShoppingListItemRow>(
    "shopping_list_items",
    userId,
    (allRows) => {
      const exists = allRows.some(
        (i) =>
          i.id === itemId &&
          i.shopping_list_id === listId &&
          i.user_id === userId
      );
      if (!exists) return { nextRows: allRows, result: false };
      return {
        nextRows: allRows.filter(
          (i) =>
            !(
              i.id === itemId &&
              i.shopping_list_id === listId &&
              i.user_id === userId
            )
        ),
        result: true,
      };
    }
  ) as boolean;
  if (!removed) throw new AppHttpError("Item not found", 404, "NOT_FOUND");
  await recalculateListEstimate(userId, listId);
}

/**
 * 5-Step Purchase Confirmation Invariant (Atomic Firestore Transaction / Harness):
 * 1) Mark purchased items
 * 2) Use confirmed actual total amount
 * 3) Create exactly ONE linked actual finance expense
 * 4) Update actual wallet/budget balance
 * 5) Prevent duplicates via idempotency key + linked_transaction_id
 */
export async function confirmShoppingListPurchase(
  userId: string,
  listId: string,
  input: {
    actual_total_minor: number;
    wallet_id?: string | null;
    budget_id?: string | null;
    payment_method?: string;
    currency: string;
    item_actuals?: Array<{
      item_id: string;
      quantity?: number;
      actual_unit_price_minor: number;
      purchased: boolean;
    }>;
  },
  idempotencyKey?: string | null
): Promise<{
  list: ShoppingListRow;
  transaction: TransactionRow;
  deduplicated: boolean;
}> {
  const effectiveKey = idempotencyKey || `ration-confirm:${listId}`;
  const now = new Date().toISOString();
  const itemActualMap = new Map(
    (input.item_actuals ?? []).map((x) => [x.item_id, x])
  );

  if (isFirebaseConfigured()) {
    const db = getAdminDb();
    if (!db) throw new AppHttpError("Firestore unavailable", 503);

    const outcome = await db.runTransaction(async (tx) => {
      const listRef = userCollection(db, userId, "shopping_lists").doc(listId);
      const listSnap = await tx.get(listRef);
      if (!listSnap.exists) {
        throw new AppHttpError("Shopping list not found.", 404, "NOT_FOUND");
      }
      const list = listSnap.data() as ShoppingListRow;
      const txCol = userCollection(db, userId, "transactions");

      // Step 5a: already linked
      if (list.linked_transaction_id) {
        const linkedSnap = await tx.get(txCol.doc(list.linked_transaction_id));
        if (linkedSnap.exists) {
          return {
            list,
            transaction: linkedSnap.data() as TransactionRow,
            deduplicated: true,
          };
        }
      }

      // Step 5b: idempotency key already used
      const idemRef = idempotencyDoc(
        db,
        userId,
        `transactions:${effectiveKey}`
      );
      const idemSnap = await tx.get(idemRef);
      if (idemSnap.exists) {
        const existingTxId = idemSnap.data()?.entityId as string | undefined;
        if (existingTxId) {
          const existingTxSnap = await tx.get(txCol.doc(existingTxId));
          if (existingTxSnap.exists) {
            return {
              list,
              transaction: existingTxSnap.data() as TransactionRow,
              deduplicated: true,
            };
          }
        }
      }

      const itemsSnap = await tx.get(
        userCollection(db, userId, "shopping_list_items").where(
          "shopping_list_id",
          "==",
          listId
        )
      );

      const targetWalletId = input.wallet_id ?? list.target_wallet_id ?? null;
      const targetBudgetId = input.budget_id ?? list.target_budget_id ?? null;
      const walletRef = targetWalletId
        ? userCollection(db, userId, "wallets").doc(targetWalletId)
        : null;
      const walletSnap = walletRef ? await tx.get(walletRef) : null;
      if (walletRef && !walletSnap?.exists) {
        throw new AppHttpError(
          "Selected wallet was not found.",
          404,
          "NOT_FOUND"
        );
      }
      if (targetBudgetId) {
        const budgetSnap = await tx.get(
          userCollection(db, userId, "budgets").doc(targetBudgetId)
        );
        if (!budgetSnap.exists) {
          throw new AppHttpError(
            "Selected budget was not found.",
            404,
            "NOT_FOUND"
          );
        }
      }

      // Step 1 & price observation
      const priceCol = userCollection(db, userId, "product_prices");
      for (const itemDoc of itemsSnap.docs) {
        const item = itemDoc.data() as ShoppingListItemRow;
        const adj = itemActualMap.get(item.id);
        let nextStatus = item.status;
        let nextActualPrice = item.actual_unit_price_minor;
        let nextQty = item.quantity;

        if (adj) {
          nextStatus = adj.purchased ? "purchased" : "skipped";
          nextActualPrice = adj.actual_unit_price_minor;
          if (adj.quantity !== undefined && adj.quantity > 0) {
            nextQty = adj.quantity;
          }
        } else if (item.status === "planned" || item.status === "in_cart") {
          nextStatus = "purchased";
          nextActualPrice =
            item.actual_unit_price_minor ?? item.estimated_unit_price_minor;
        }

        tx.update(itemDoc.ref, {
          status: nextStatus,
          quantity: nextQty,
          actual_unit_price_minor: nextActualPrice,
          updated_at: now,
        });

        if (
          item.product_id &&
          nextStatus === "purchased" &&
          nextActualPrice &&
          nextActualPrice > 0
        ) {
          const pRef = priceCol.doc();
          const priceRow: ProductPriceRow = {
            id: pRef.id,
            user_id: userId,
            product_id: item.product_id,
            unit_price_minor: nextActualPrice,
            unit: item.unit,
            quantity_basis: 1,
            store_name: "",
            observed_at: now,
            created_at: now,
          };
          tx.set(pRef, priceRow);
        }
      }

      // Step 3: single actual expense transaction
      const newTxRef = txCol.doc();
      const newTx: TransactionRow = {
        id: newTxRef.id,
        user_id: userId,
        wallet_id: targetWalletId,
        budget_id: targetBudgetId,
        category_id: null,
        type: "expense",
        status: "actual",
        amount_minor: input.actual_total_minor,
        currency: input.currency.toUpperCase(),
        category_name: "Groceries & Ration",
        payment_method: input.payment_method || "upi",
        merchant_or_title: `Ration: ${list.title}`,
        notes: "Confirmed grocery purchase",
        source_module: "ration",
        source_id: listId,
        receipt_path: null,
        occurred_at: now,
        idempotency_key: effectiveKey,
        created_at: now,
        updated_at: now,
      };
      tx.set(newTxRef, newTx);
      tx.set(idemRef, {
        entityCollection: "transactions",
        entityId: newTx.id,
        created_at: now,
      });

      // Step 4: debit wallet balance atomically
      if (walletRef && walletSnap?.exists) {
        const w = walletSnap.data() as WalletRow;
        tx.update(walletRef, {
          current_balance_minor: addMinor(
            w.current_balance_minor,
            -input.actual_total_minor
          ),
          updated_at: now,
        });
      }

      const updatedList: ShoppingListRow = {
        ...list,
        status: "purchased",
        actual_total_minor: input.actual_total_minor,
        target_wallet_id: targetWalletId,
        target_budget_id: targetBudgetId,
        linked_transaction_id: newTx.id,
        confirmed_at: now,
        updated_at: now,
      };
      tx.set(listRef, updatedList);

      return {
        list: updatedList,
        transaction: newTx,
        deduplicated: false,
      };
    });

    if (!outcome.deduplicated) {
      await recordAuditLog({
        userId,
        action: "ration.purchase_confirmed",
        entityType: "shopping_list",
        entityId: listId,
        metadata: {
          transaction_id: outcome.transaction.id,
          actual_total_minor: input.actual_total_minor,
        },
      });
    }

    return outcome;
  }

  // Local Harness Mode — atomic single-state mutation with idempotency checked
  // BEFORE mutating items or inserting price history (FIX-006 / FIX-009).
  if (!isLocalHarnessAllowed()) {
    throw new AppHttpError("Database unavailable", 503);
  }

  const outcome = mutateHarnessState<{
    list: ShoppingListRow;
    transaction: TransactionRow;
    deduplicated: boolean;
  }>((state) => {
    const lists = (state.collections.shopping_lists ??
      []) as unknown as ShoppingListRow[];
    const items = (state.collections.shopping_list_items ??
      []) as unknown as ShoppingListItemRow[];
    const txRows = (state.collections.transactions ??
      []) as unknown as TransactionRow[];
    const wallets = (state.collections.wallets ?? []) as unknown as WalletRow[];
    const budgets = (state.collections.budgets ?? []) as unknown as BudgetRow[];
    const prices = (state.collections.product_prices ??
      []) as unknown as ProductPriceRow[];

    const list = lists.find((l) => l.id === listId && l.user_id === userId);
    if (!list) {
      throw new AppHttpError("Shopping list not found.", 404, "NOT_FOUND");
    }

    // Step 5a: already linked to transaction
    if (list.linked_transaction_id) {
      const linkedTx = txRows.find(
        (t) => t.id === list.linked_transaction_id && t.user_id === userId
      );
      if (linkedTx) {
        return { list, transaction: linkedTx, deduplicated: true };
      }
    }

    // Step 5b: idempotency key already used — MUST check before item/price writes
    const dupTx = txRows.find(
      (t) => t.user_id === userId && t.idempotency_key === effectiveKey
    );
    if (dupTx) {
      return { list, transaction: dupTx, deduplicated: true };
    }

    const targetWalletId = input.wallet_id ?? list.target_wallet_id ?? null;
    const targetBudgetId = input.budget_id ?? list.target_budget_id ?? null;
    if (
      targetWalletId &&
      !wallets.some((w) => w.id === targetWalletId && w.user_id === userId)
    ) {
      throw new AppHttpError("Selected wallet was not found.", 404, "NOT_FOUND");
    }
    if (
      targetBudgetId &&
      !budgets.some((b) => b.id === targetBudgetId && b.user_id === userId)
    ) {
      throw new AppHttpError("Selected budget was not found.", 404, "NOT_FOUND");
    }

    const newPrices: ProductPriceRow[] = [];
    const nextItems = items.map((item) => {
      if (item.shopping_list_id !== listId || item.user_id !== userId) {
        return item;
      }
      const adj = itemActualMap.get(item.id);
      let nextStatus = item.status;
      let nextActualPrice = item.actual_unit_price_minor;
      let nextQty = item.quantity;

      if (adj) {
        nextStatus = adj.purchased ? "purchased" : "skipped";
        nextActualPrice = adj.actual_unit_price_minor;
        if (adj.quantity !== undefined && adj.quantity > 0) {
          nextQty = adj.quantity;
        }
      } else if (item.status === "planned" || item.status === "in_cart") {
        nextStatus = "purchased";
        nextActualPrice =
          item.actual_unit_price_minor ?? item.estimated_unit_price_minor;
      }

      if (
        item.product_id &&
        nextStatus === "purchased" &&
        nextActualPrice &&
        nextActualPrice > 0
      ) {
        newPrices.push({
          id: crypto.randomUUID(),
          user_id: userId,
          product_id: item.product_id,
          unit_price_minor: nextActualPrice,
          unit: item.unit,
          quantity_basis: 1,
          store_name: "",
          observed_at: now,
          created_at: now,
        });
      }

      return {
        ...item,
        status: nextStatus,
        quantity: nextQty,
        actual_unit_price_minor: nextActualPrice,
        updated_at: now,
      };
    });

    const newTx: TransactionRow = {
      id: crypto.randomUUID(),
      user_id: userId,
      wallet_id: targetWalletId,
      destination_wallet_id: null,
      budget_id: targetBudgetId,
      category_id: null,
      type: "expense",
      status: "actual",
      amount_minor: input.actual_total_minor,
      currency: input.currency.toUpperCase(),
      category_name: "Groceries & Ration",
      payment_method: input.payment_method || "upi",
      merchant_or_title: `Ration: ${list.title}`,
      notes: "Confirmed grocery purchase",
      source_module: "ration",
      source_id: listId,
      receipt_path: null,
      occurred_at: now,
      idempotency_key: effectiveKey,
      created_at: now,
      updated_at: now,
    };

    const updatedList: ShoppingListRow = {
      ...list,
      status: "purchased",
      actual_total_minor: input.actual_total_minor,
      target_wallet_id: targetWalletId,
      target_budget_id: targetBudgetId,
      linked_transaction_id: newTx.id,
      confirmed_at: now,
      updated_at: now,
    };

    state.collections.shopping_list_items = nextItems as unknown as Array<
      Record<string, unknown>
    >;
    state.collections.product_prices = [
      ...prices,
      ...newPrices,
    ] as unknown as Array<Record<string, unknown>>;
    state.collections.transactions = [...txRows, newTx] as unknown as Array<
      Record<string, unknown>
    >;
    state.collections.wallets = (targetWalletId
      ? wallets.map((w) =>
          w.id === targetWalletId && w.user_id === userId
            ? {
                ...w,
                current_balance_minor: addMinor(
                  w.current_balance_minor,
                  -input.actual_total_minor
                ),
                updated_at: now,
              }
            : w
        )
      : wallets) as unknown as Array<Record<string, unknown>>;
    state.collections.shopping_lists = lists.map((l) =>
      l.id === listId && l.user_id === userId ? updatedList : l
    ) as unknown as Array<Record<string, unknown>>;

    return {
      list: updatedList,
      transaction: newTx,
      deduplicated: false,
    };
  });

  if (!outcome.deduplicated) {
    await recordAuditLog({
      userId,
      action: "ration.purchase_confirmed",
      entityType: "shopping_list",
      entityId: listId,
      metadata: {
        transaction_id: outcome.transaction.id,
        actual_total_minor: input.actual_total_minor,
      },
    });
  }

  return outcome;
}
