import { LandingTopBar } from "@/components/landing/LandingTopBar";
import { DemoStudioClient } from "@/components/demo/DemoStudioClient";
import { getCurrentEpochMs } from "@/lib/date";
import { getAuthenticatedUser } from "@/services/auth/session";

export const dynamic = "force-dynamic";

export default async function DemoPage() {
  const user = await getAuthenticatedUser();
  const initialNowMs = getCurrentEpochMs();

  return (
    <div className="min-h-screen w-full obsidian-shell text-[#111111]">
      <LandingTopBar isSignedIn={Boolean(user)} />
      <main>
        <DemoStudioClient
          initialNowMs={initialNowMs}
          isSignedIn={Boolean(user)}
        />
      </main>
    </div>
  );
}
