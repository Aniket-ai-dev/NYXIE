import {
  MemphisGeometricHeader,
  NyxeMiniBadge,
} from "@/components/ui/neo-artwork";
import { APP_CONFIG } from "@/lib/config";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { getUserIdentityBundle } from "@/services/database/identity";
import { OnboardingForm } from "./OnboardingForm";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const user = await requireAuthenticatedUser();
  const identity = await getUserIdentityBundle(user.id);

  return (
    <div className="min-h-screen brutal-dots-yellow px-4 py-8 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-2xl">
        <div className="mb-5 flex items-center gap-3 text-[#111111]">
          <NyxeMiniBadge className="h-11 w-11 sm:h-11 sm:w-11" />
          <div className="min-w-0">
            <span className="inline-block rounded-full border border-[#111111] bg-[#BAFCA2] px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-[#111111]">
              Welcome to {APP_CONFIG.appName}
            </span>
            <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight">
              Tailor your personal workspace
            </h1>
          </div>
        </div>

        <div className="overflow-hidden rounded-[26px] border-2 border-[#111111] bg-[#FFFDF7] text-[#111111] shadow-[5px_5px_0_#111111]">
          <MemphisGeometricHeader className="h-20 border-b-2 border-[#111111] bg-[#FAF6EE]" />
          <div className="p-5 sm:p-8">
            <OnboardingForm
              defaultDisplayName={
                identity?.profile.display_name || user.email.split("@")[0] || ""
              }
              defaultCurrency={
                identity?.preferences.currency ?? APP_CONFIG.defaultCurrency
              }
              defaultTimezone={
                identity?.preferences.timezone ?? APP_CONFIG.defaultTimezone
              }
              defaultModules={
                identity?.preferences.enabled_modules ??
                APP_CONFIG.defaultEnabledModules
              }
            />
          </div>
        </div>
      </div>
    </div>
  );
}
