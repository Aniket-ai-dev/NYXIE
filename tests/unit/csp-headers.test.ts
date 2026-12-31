// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

function parseCsp(headerValue: string): Record<string, string[]> {
  const directives: Record<string, string[]> = {};
  for (const part of headerValue.split(";")) {
    const tokens = part.trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;
    const [name, ...sources] = tokens;
    directives[name] = sources;
  }
  return directives;
}

describe("next.config.ts security headers and environment-gated CSP", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("removes unsafe-inline from script-src and omits Vercel Toolbar/Pusher origins in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.resetModules();
    const { default: nextConfig } = await import("../../next.config");
    const headerRules = await nextConfig.headers?.();
    const catchAllRule = headerRules?.find((rule) => rule.source === "/(.*)");
    expect(catchAllRule).toBeDefined();

    const cspEntry = catchAllRule?.headers.find(
      (header) => header.key === "Content-Security-Policy"
    );
    expect(cspEntry).toBeDefined();
    const csp = parseCsp(cspEntry!.value);

    expect(csp["script-src"]).not.toContain("'unsafe-inline'");
    expect(csp["script-src"]).not.toContain("https://vercel.live");
    expect(csp["connect-src"]).not.toContain("https://*.pusher.com");
    expect(csp["frame-src"]).not.toContain("https://vercel.live");
    expect(csp["script-src"]).toContain("https://apis.google.com");
    expect(csp["script-src"]).toContain("https://www.gstatic.com");
    expect(csp["object-src"]).toEqual(["'none'"]);
    expect(csp["frame-ancestors"]).toEqual(["'none'"]);
    expect(csp["base-uri"]).toEqual(["'self'"]);
    expect(csp["form-action"]).toEqual(["'self'"]);

    const hsts = catchAllRule?.headers.find(
      (header) => header.key === "Strict-Transport-Security"
    );
    expect(hsts?.value).toContain("max-age=");
    expect(hsts?.value).not.toContain("preload");
  });

  it("gates Vercel Live / Pusher origins to non-production preview environments", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.resetModules();
    const { default: nextConfig } = await import("../../next.config");
    const headerRules = await nextConfig.headers?.();
    const catchAllRule = headerRules?.find((rule) => rule.source === "/(.*)");
    const cspEntry = catchAllRule?.headers.find(
      (header) => header.key === "Content-Security-Policy"
    );
    const csp = parseCsp(cspEntry!.value);

    expect(csp["script-src"]).toContain("https://vercel.live");
    expect(csp["connect-src"]).toEqual(
      expect.arrayContaining([
        "https://vercel.live",
        "https://*.pusher.com",
        "wss://*.pusher.com",
      ])
    );
    expect(csp["script-src"]).not.toContain("'unsafe-inline'");
  });
});
