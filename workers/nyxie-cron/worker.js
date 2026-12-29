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
      console.error("[nyxie-cron] Missing NYXIE_APP_URL or CRON_SECRET binding.");
      return;
    }

    const endpoint = `${baseUrl}/api/cron/notifications`;
    const task = (async () => {
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: {
            "x-cron-secret": secret,
            "content-type": "application/json",
            "user-agent": "nyxie-cloudflare-cron/1.0",
          },
        });

        const text = await response.text();
        if (!response.ok) {
          console.error("[nyxie-cron] Dispatch returned non-2xx", {
            cron: controller.cron,
            status: response.status,
            body: text.slice(0, 300),
          });
          return;
        }

        console.log("[nyxie-cron] Dispatch OK", {
          cron: controller.cron,
          status: response.status,
          body: text.slice(0, 300),
        });
      } catch (err) {
        console.error("[nyxie-cron] Request failed", {
          cron: controller.cron,
          error: err instanceof Error ? err.message : String(err),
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
