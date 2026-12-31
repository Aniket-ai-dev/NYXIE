import { redirect } from "next/navigation";
import { isFirebaseConfigured } from "@/lib/env";
import { getAuthenticatedUser } from "@/services/auth/session";
import { LoginFormClient } from "./LoginFormClient";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams?: Promise<{ expired?: string }>;
}) {
  const user = await getAuthenticatedUser();
  if (user) {
    redirect("/dashboard");
  }
  const params = (await searchParams) ?? {};
  return (
    <LoginFormClient
      googleSignInEnabled={isFirebaseConfigured()}
      sessionExpired={params.expired === "1"}
    />
  );
}
