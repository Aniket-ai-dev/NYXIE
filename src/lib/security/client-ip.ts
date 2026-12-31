import type { NextRequest } from "next/server";

/**
 * Extracts client IP from trusted hosting platform headers only.
 * Avoids blindly trusting spoofable first hops of `x-forwarded-for`.
 */
export function getTrustedClientIp(
  request: NextRequest | { headers: Headers }
): string {
  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;

  const vercelIp = request.headers.get("x-vercel-forwarded-for")
    ?.split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .pop();
  if (vercelIp) return vercelIp;

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  // Fallback only to the rightmost proxy-appended hop when running behind a proxy
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const hops = xff
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (hops.length > 0) return hops[hops.length - 1]!;
  }

  return "local";
}
