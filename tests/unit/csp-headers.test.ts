// @vitest-environment node
import { NextRequest } from "next/server";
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

describe("next.config.ts security headers and CSP with Vercel Toolbar enabled", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("removes unsafe-inline from script-src and allows full Vercel Toolbar and GTM origins in production", async () => {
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
    expect(csp["script-src"]).toContain("https://vercel.live");
    expect(csp["style-src"]).toContain("https://vercel.live");
    expect(csp["img-src"]).toEqual(
      expect.arrayContaining([
        "https://www.googletagmanager.com",
        "https://vercel.live",
        "https://vercel.com",
      ])
    );
    expect(csp["font-src"]).toEqual(
      expect.arrayContaining(["https://vercel.live", "https://assets.vercel.com"])
    );
    expect(csp["connect-src"]).toEqual(
      expect.arrayContaining([
        "https://vercel.live",
        "https://*.pusher.com",
        "wss://*.pusher.com",
      ])
    );
    expect(csp["frame-src"]).toContain("https://vercel.live");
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

  it("keeps Vercel Live / Pusher and GTM origins enabled in preview environments", async () => {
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
    expect(csp["img-src"]).toContain("https://www.googletagmanager.com");
    expect(csp["frame-src"]).toContain("https://vercel.live");
    expect(csp["script-src"]).not.toContain("'unsafe-inline'");
  });

  it("emits strict nonce-based CSP in proxy() allowing GTM img-src and full Vercel Toolbar origins in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.resetModules();
    const { proxy } = await import("@/proxy");
    const response = await proxy(
      new NextRequest("https://nyxie-rho.vercel.app/signup")
    );
    const cspHeader = response.headers.get("Content-Security-Policy");
    expect(cspHeader).toBeTruthy();
    const csp = parseCsp(cspHeader!);

    expect(csp["script-src"].some((src) => src.startsWith("'nonce-"))).toBe(
      true
    );
    expect(csp["script-src"]).toContain("'strict-dynamic'");
    expect(csp["script-src"]).not.toContain("'unsafe-inline'");
    expect(csp["script-src"]).toContain("https://vercel.live");
    expect(csp["style-src"]).toContain("https://vercel.live");
    expect(csp["img-src"]).toEqual(
      expect.arrayContaining([
        "https://www.googletagmanager.com",
        "https://vercel.live",
        "https://vercel.com",
      ])
    );
    expect(csp["font-src"]).toEqual(
      expect.arrayContaining(["https://vercel.live", "https://assets.vercel.com"])
    );
    expect(csp["connect-src"]).toEqual(
      expect.arrayContaining([
        "https://vercel.live",
        "https://*.pusher.com",
        "wss://*.pusher.com",
      ])
    );
    expect(csp["frame-src"]).toContain("https://vercel.live");
  });
});
