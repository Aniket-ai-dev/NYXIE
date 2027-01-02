import Link from "next/link";
import { getLocalDateKey } from "@/lib/date";
import { listFutureLettersSafe } from "@/modules/life/service";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";
import { LettersClient } from "./LettersClient";

export default async function FutureLettersPage() {
  const user = await requireAuthenticatedUser();
  const identity = await getUserIdentityBundle(user.id);
  const tz = identity?.preferences.timezone ?? "Asia/Kolkata";
  const todayLocal = getLocalDateKey(new Date(), tz);
  const [y, m, d] = todayLocal.split("-").map(Number);
  const defaultRevealDate = new Date(Date.UTC(y + 1, m - 1, d))
    .toISOString()
    .slice(0, 10);
  const letters = await listFutureLettersSafe(user.id, todayLocal);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Future-Self Letters
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Private letters sealed until your chosen reveal date with hard server-side enforcement.
          </p>
        </div>
        <Link
          href="/life"
          className="inline-flex min-h-[40px] items-center rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-card)] px-4 text-xs font-extrabold hover:bg-[#FDFD96] hover:text-[#111111]"
        >
          ← Back to Life Hub
        </Link>
      </div>
      <LettersClient letters={letters} defaultRevealDate={defaultRevealDate} />
    </div>
  );
}
