import Link from "next/link";
import { notFound } from "next/navigation";
import {
  getShoppingListDetail,
  listProducts,
} from "@/modules/ration/service";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";
import { ListDetailClient } from "./ListDetailClient";

export default async function ShoppingListDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireAuthenticatedUser();
  const { id } = await props.params;
  const [identity, detail, { products, prices }] = await Promise.all([
    getUserIdentityBundle(user.id),
    getShoppingListDetail(user.id, id),
    listProducts(user.id),
  ]);

  if (!detail) {
    notFound();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            {detail.list.title}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {detail.list.list_type.replace("_", " ")} checklist
          </p>
        </div>
        <Link
          href="/ration/lists"
          className="inline-flex min-h-[42px] w-full sm:w-auto items-center justify-center rounded-xl border-2 border-[#111111] bg-[#FFFDF7] px-4 text-sm font-bold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#FDFD96]"
        >
          All Lists
        </Link>
      </div>

      <ListDetailClient
        currency={identity?.preferences.currency ?? "INR"}
        list={detail.list}
        items={detail.items}
        products={products}
        prices={prices}
      />
    </div>
  );
}
