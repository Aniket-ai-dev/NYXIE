// First-party Service Worker for NYXIE (Turbopack-compatible)
// Security invariant: NEVER cache authenticated HTML navigation responses.
const CACHE_NAME = "nyxie-shell-v4";
const SHELL_URLS = [
  "/offline",
  "/manifest.json",
  "/favicon.ico",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-192.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png",
];

const PUBLIC_STATIC_EXACT = new Set([
  "/offline",
  "/manifest.json",
  "/favicon.ico",
]);

function isDevLocalhost(url) {
  return (
    (url.hostname === "localhost" || url.hostname === "127.0.0.1") &&
    url.port === "3000"
  );
}

function isApprovedStaticPath(pathname) {
  return (
    PUBLIC_STATIC_EXACT.has(pathname) ||
    pathname.startsWith("/_next/static/") ||
    pathname.startsWith("/icons/")
  );
}

function sanitizeTargetUrl(rawUrl) {
  if (
    typeof rawUrl === "string" &&
    rawUrl.startsWith("/") &&
    !rawUrl.startsWith("//") &&
    !rawUrl.includes("\\")
  ) {
    return rawUrl;
  }
  return "/notifications";
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          SHELL_URLS.map((url) =>
            cache.add(url).catch((err) => {
              console.warn("[sw] Failed to precache shell asset:", url, err);
            })
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE_NAME)
            .map((oldKey) => caches.delete(oldKey))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/__/auth/")
  ) {
    return;
  }

  // Navigation requests: network-first with /offline fallback ONLY.
  // Never store authenticated HTML responses in Cache Storage.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const offlineFallback = await caches.match("/offline");
        return (
          offlineFallback ||
          new Response("You are offline.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          })
        );
      })
    );
    return;
  }

  // Approved public static assets only (skip localhost dev port 3000)
  if (isApprovedStaticPath(url.pathname) && !isDevLocalhost(url)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request)
            .then((res) => {
              if (res.ok && res.type === "basic") {
                const copy = res.clone();
                caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
              }
              return res;
            })
            .catch(() => Response.error())
      )
    );
  }
});

// Web Push notification handler
self.addEventListener("push", (event) => {
  let payload = {
    title: "NYXIE Reminder",
    body: "You have a scheduled update.",
    url: "/notifications",
    tag: "nyxie-push",
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === "object") {
        payload = {
          title:
            typeof parsed.title === "string" && parsed.title.trim()
              ? parsed.title.trim()
              : payload.title,
          body: typeof parsed.body === "string" ? parsed.body : payload.body,
          url: sanitizeTargetUrl(parsed.url),
          tag:
            typeof parsed.tag === "string" && parsed.tag.trim()
              ? parsed.tag.trim()
              : payload.tag,
        };
      }
    } catch {
      try {
        const text = event.data.text();
        if (text && text.trim()) {
          payload.body = text.trim().slice(0, 300);
        }
      } catch {
        // Keep default fallback payload
      }
    }
  }

  const targetUrl = sanitizeTargetUrl(payload.url);
  event.waitUntil(
    self.registration
      .showNotification(payload.title, {
        body: payload.body,
        icon: "/icons/icon-192.png",
        badge: "/icons/icon-192.png",
        tag: payload.tag,
        renotify: true,
        vibrate: [100, 50, 100],
        data: {
          url: targetUrl,
          timestamp: Date.now(),
        },
      })
      .catch((err) => {
        console.error("[sw] showNotification failed:", err);
        throw err;
      })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawUrl =
    event.notification.data && typeof event.notification.data.url === "string"
      ? event.notification.data.url
      : "/notifications";
  const targetPath = sanitizeTargetUrl(rawUrl);
  const absoluteUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async (clients) => {
        for (const client of clients) {
          if (client.url.startsWith(self.location.origin) && "focus" in client) {
            if ("navigate" in client) {
              try {
                const navigated = await client.navigate(absoluteUrl);
                if (navigated && "focus" in navigated) {
                  return navigated.focus();
                }
              } catch {
                // Fall back to focusing existing client or opening a new window
              }
            }
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(absoluteUrl);
        }
        return undefined;
      })
  );
});
