import Link from "next/link";
import { getLocalDateKey } from "@/lib/date";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";
import { DatesClient } from "./DatesClient";

export default async function ImportantDatesPage() {
  const user = await requireAuthenticatedUser();
  const identity = await getUserIdentityBundle(user.id);
  const tz = identity?.preferences.timezone ?? "Asia/Kolkata";
  const year = Number(getLocalDateKey(new Date(), tz).slice(0, 4));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Important Dates & Indian Holidays
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Works 100% offline with national holidays plus optional state selection (2026–2030).
          </p>
        </div>
        <Link
          href="/life"
          className="inline-flex min-h-[40px] items-center rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-card)] px-4 text-xs font-extrabold hover:bg-[#FDFD96] hover:text-[#111111]"
        >
          ← Back to Life Hub
        </Link>
      </div>
      <DatesClient defaultYear={year} />
    </div>
  );
}
