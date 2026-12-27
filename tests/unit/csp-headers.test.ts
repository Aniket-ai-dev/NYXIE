// @vitest-environment node
import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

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

describe("next.config.ts Content-Security-Policy headers", () => {
  it("allows Vercel Live / Toolbar origins alongside Firebase and strict defaults", async () => {
    const headerRules = await nextConfig.headers?.();
    expect(headerRules).toBeDefined();

    const catchAllRule = headerRules?.find((rule) => rule.source === "/(.*)");
    expect(catchAllRule).toBeDefined();

    const cspEntry = catchAllRule?.headers.find(
      (header) => header.key === "Content-Security-Policy"
    );
    expect(cspEntry).toBeDefined();

    const csp = parseCsp(cspEntry!.value);

    expect(csp["script-src"]).toContain("https://vercel.live");
    expect(csp["script-src"]).toContain("https://apis.google.com");
    expect(csp["script-src"]).toContain("https://www.gstatic.com");
    expect(csp["script-src"]).toContain("https://www.googletagmanager.com");

    expect(csp["style-src"]).toContain("https://vercel.live");
    expect(csp["img-src"]).toEqual(
      expect.arrayContaining(["https://vercel.live", "https://vercel.com"])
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

    expect(csp["frame-ancestors"]).toEqual(["'none'"]);
    expect(csp["base-uri"]).toEqual(["'self'"]);
    expect(csp["form-action"]).toEqual(["'self'"]);
  });
});
