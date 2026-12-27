import { NextRequest, NextResponse } from "next/server";
import { requireApiContext } from "@/lib/security/api-guard";
import { toSafeErrorResponse } from "@/lib/security/sanitize";
import { pushSubscribeSchema } from "@/modules/notifications/schema";
import { registerPushSubscription } from "@/modules/notifications/scheduler";

export async function POST(request: NextRequest) {
  try {
    const { user } = await requireApiContext(request);
    const body = await request.json();
    const parsed = pushSubscribeSchema.parse(body);
    const subscription = await registerPushSubscription(user.id, {
      endpoint: parsed.endpoint,
      p256dh: parsed.keys.p256dh,
      auth: parsed.keys.auth,
      userAgent: parsed.userAgent ?? request.headers.get("user-agent") ?? "",
    });
    return NextResponse.json({ subscription }, { status: 201 });
  } catch (error) {
    return toSafeErrorResponse(error);
  }
}
