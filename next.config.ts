import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";
// Q1 decision: restrict Vercel Live / Toolbar origins to development and preview only.
const allowVercelLive = isDev || process.env.VERCEL_ENV === "preview";

const rawAuthDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim() ?? "";
const customAuthOrigin =
  rawAuthDomain &&
  !rawAuthDomain.includes("your-project-id") &&
  /^[a-zA-Z0-9.-]+$/.test(rawAuthDomain)
    ? `https://${rawAuthDomain}`
    : "";

const frameSrcList = [
  "'self'",
  "https://*.firebaseapp.com",
  "https://*.web.app",
  "https://accounts.google.com",
  ...(allowVercelLive ? ["https://vercel.live"] : []),
  customAuthOrigin,
]
  .filter(Boolean)
  .join(" ");

const staticFallbackCsp = [
  "default-src 'self'",
  `script-src 'self'${isDev ? " 'unsafe-eval'" : ""} https://www.googletagmanager.com https://apis.google.com https://www.gstatic.com${allowVercelLive ? " https://vercel.live" : ""}`,
  `style-src 'self' 'unsafe-inline'${allowVercelLive ? " https://vercel.live" : ""}`,
  `img-src 'self' data: blob: https://firebasestorage.googleapis.com https://storage.googleapis.com https://*.google-analytics.com https://www.googletagmanager.com https://*.googleusercontent.com${allowVercelLive ? " https://vercel.live https://vercel.com" : ""}`,
  `font-src 'self' data:${allowVercelLive ? " https://vercel.live https://assets.vercel.com" : ""}`,
  `connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://*.googleapis.com https://*.firebaseio.com https://firebasestorage.googleapis.com https://*.google-analytics.com https://analytics.google.com https://www.googletagmanager.com https://apis.google.com https://www.gstatic.com https://accounts.google.com${allowVercelLive ? " https://vercel.live https://*.pusher.com wss://*.pusher.com" : ""}`,
  `frame-src ${frameSrcList}`,
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const commonHeaders = [
  { key: "Content-Security-Policy", value: staticFallbackCsp },
  {
    key: "Cross-Origin-Opener-Policy",
    value: "same-origin-allow-popups",
  },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
  ...(process.env.VERCEL_ENV === "production" || process.env.FORCE_HSTS === "1"
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=31536000; includeSubDomains",
        },
      ]
    : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["web-push"],
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: commonHeaders,
      },
      {
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8",
          },
          {
            key: "Service-Worker-Allowed",
            value: "/",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
