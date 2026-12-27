import Link from "next/link";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";
import { SettingsFormClient } from "./SettingsFormClient";

export default async function SettingsPage() {
  const user = await requireAuthenticatedUser();
  const identity = await getUserIdentityBundle(user.id);

  if (!identity) {
    return null;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Application Settings
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Configure currency, timezone, modules, appearance, and AI access.
          </p>
        </div>
        <Link
          href="/settings/ai"
          className="inline-flex min-h-[42px] w-full sm:w-auto items-center justify-center rounded-xl border-2 border-[#111111] bg-[#C4A1FF] px-4 text-sm font-bold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#A388EE]"
        >
          AI Provider Config
        </Link>
      </div>

      <SettingsFormClient
        profile={identity.profile}
        preferences={identity.preferences}
        settings={identity.settings}
      />
    </div>
  );
}
