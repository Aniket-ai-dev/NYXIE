import Link from "next/link";
import { listTravelItems } from "@/modules/life/service";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";
import { TravelClient } from "./TravelClient";

export default async function TravelBucketListPage() {
  const user = await requireAuthenticatedUser();
  const [identity, items] = await Promise.all([
    getUserIdentityBundle(user.id),
    listTravelItems(user.id),
  ]);
  const currency = identity?.preferences.currency ?? "INR";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Travel Bucket List
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Track planned destinations, budgets, and visited milestones. Planned travel budgets never touch your actual bank balance.
          </p>
        </div>
        <Link
          href="/life"
          className="inline-flex min-h-[40px] items-center rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-card)] px-4 text-xs font-extrabold hover:bg-[#FDFD96] hover:text-[#111111]"
        >
          ← Back to Life Hub
        </Link>
      </div>
      <TravelClient items={items} currency={currency} />
    </div>
  );
}
