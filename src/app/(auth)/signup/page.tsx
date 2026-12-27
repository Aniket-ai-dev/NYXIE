import { isFirebaseConfigured } from "@/lib/env";
import { SignUpFormClient } from "./SignUpFormClient";

export const dynamic = "force-dynamic";

export default function SignUpPage() {
  return <SignUpFormClient googleSignInEnabled={isFirebaseConfigured()} />;
}
