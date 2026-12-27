import Link from "next/link";
import { listProducts } from "@/modules/ration/service";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";
import { ProductsClient } from "./ProductsClient";

export default async function ProductCataloguePage() {
  const user = await requireAuthenticatedUser();
  const [identity, { products, prices }] = await Promise.all([
    getUserIdentityBundle(user.id),
    listProducts(user.id),
  ]);

  const currency = identity?.preferences.currency ?? "INR";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Product Catalogue
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Track staple units and historical price comparisons across stores.
          </p>
        </div>
        <Link
          href="/ration"
          className="inline-flex min-h-[42px] w-full sm:w-auto items-center justify-center rounded-xl border-2 border-[#111111] bg-[#FFFDF7] px-4 text-sm font-bold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#BAFCA2]"
        >
          Back to Ration Overview
        </Link>
      </div>

      <ProductsClient currency={currency} products={products} prices={prices} />
    </div>
  );
}
