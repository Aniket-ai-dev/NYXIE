import Link from "next/link";
import { listJoyItems } from "@/modules/life/service";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { JoyClient } from "./JoyClient";

export default async function JoyListPage() {
  const user = await requireAuthenticatedUser();
  const items = await listJoyItems(user.id);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            27 Things to Experience
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Your personal Joy List for experiences, skills, books, destinations, and milestones.
          </p>
        </div>
        <Link
          href="/life"
          className="inline-flex min-h-[40px] items-center rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-card)] px-4 text-xs font-extrabold hover:bg-[#FDFD96] hover:text-[#111111]"
        >
          ← Back to Life Hub
        </Link>
      </div>
      <JoyClient items={items} />
    </div>
  );
}
