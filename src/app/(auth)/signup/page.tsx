import { redirect } from "next/navigation";
import { isFirebaseConfigured } from "@/lib/env";
import { getAuthenticatedUser } from "@/services/auth/session";
import { SignUpFormClient } from "./SignUpFormClient";

export const dynamic = "force-dynamic";

export default async function SignUpPage() {
  const user = await getAuthenticatedUser();
  if (user) {
    redirect("/dashboard");
  }
  return <SignUpFormClient googleSignInEnabled={isFirebaseConfigured()} />;
}
