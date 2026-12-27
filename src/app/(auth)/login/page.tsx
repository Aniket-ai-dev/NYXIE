import { isFirebaseConfigured } from "@/lib/env";
import { LoginFormClient } from "./LoginFormClient";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  return <LoginFormClient googleSignInEnabled={isFirebaseConfigured()} />;
}
