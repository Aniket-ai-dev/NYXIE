/**
 * Free-tier Cloudflare Worker Cron Trigger for NYXIE notification dispatch.
 *
 * Required Cloudflare secrets / variables (set via `wrangler secret put` or Dashboard):
 *   - NYXIE_APP_URL : e.g. "https://your-app.vercel.app" (no trailing slash)
 *   - CRON_SECRET   : exact same value as Vercel's CRON_SECRET env var
 */
const worker = {
  async scheduled(controller, env, ctx) {
    const baseUrl = String(env.NYXIE_APP_URL || "").replace(/\/+$/, "");
    const secret = String(env.CRON_SECRET || "").trim();

    if (!baseUrl || !secret) {
      console.error("[nyxie-cron] Missing required worker bindings.");
      return;
    }

    const endpoint = `${baseUrl}/api/cron/notifications`;
    const startedAt = Date.now();
    const task = (async () => {
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          redirect: "error",
          headers: {
            "x-cron-secret": secret,
            "content-type": "application/json",
            "user-agent": "nyxie-cloudflare-cron/1.0",
          },
        });

        // Only log safe numeric metrics — never upstream response bodies (FIX-022).
        const data = await response.json().catch(() => null);
        const safeMetrics = {
          cron: controller.cron,
          status: response.status,
          durationMs: Date.now() - startedAt,
          processed:
            typeof data?.processed === "number" ? data.processed : undefined,
          sentCount:
            typeof data?.sentCount === "number" ? data.sentCount : undefined,
          deferredCount:
            typeof data?.deferredCount === "number"
              ? data.deferredCount
              : undefined,
          failedCount:
            typeof data?.failedCount === "number" ? data.failedCount : undefined,
        };

        if (!response.ok) {
          console.error("[nyxie-cron] Dispatch returned non-2xx", safeMetrics);
          return;
        }

        console.info("[nyxie-cron] Dispatch OK", safeMetrics);
      } catch (err) {
        console.error("[nyxie-cron] Request failed", {
          cron: controller.cron,
          durationMs: Date.now() - startedAt,
          errorType: err instanceof Error ? err.name : "Error",
        });
      }
    })();

    ctx.waitUntil(task);
  },

  async fetch() {
    return new Response("NYXIE Cron Worker is running. Triggered via Cron.", {
      status: 200,
    });
  },
};

export default worker;
