import { NextResponse } from "next/server";
import { APP_CONFIG } from "@/lib/config";
import { isFirebaseConfigured, isLocalHarnessAllowed } from "@/lib/env";

export async function GET() {
  return NextResponse.json({
    ok: true,
    app: APP_CONFIG.appName,
    mode: isFirebaseConfigured()
      ? "firebase"
      : isLocalHarnessAllowed()
        ? "local-harness"
        : "unconfigured",
    timestamp: new Date().toISOString(),
  });
}
