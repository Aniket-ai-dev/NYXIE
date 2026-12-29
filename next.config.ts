import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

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
  "https://vercel.live",
  customAuthOrigin,
]
  .filter(Boolean)
  .join(" ");

const cspHeader = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://www.googletagmanager.com https://apis.google.com https://www.gstatic.com https://vercel.live`,
  "style-src 'self' 'unsafe-inline' https://vercel.live",
  "img-src 'self' data: blob: https://firebasestorage.googleapis.com https://storage.googleapis.com https://*.google-analytics.com https://*.googleusercontent.com https://vercel.live https://vercel.com",
  "font-src 'self' data: https://vercel.live https://assets.vercel.com",
  "connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://*.googleapis.com https://*.firebaseio.com https://firebasestorage.googleapis.com https://*.google-analytics.com https://analytics.google.com https://www.googletagmanager.com https://apis.google.com https://www.gstatic.com https://accounts.google.com https://vercel.live https://*.pusher.com wss://*.pusher.com",
  `frame-src ${frameSrcList}`,
  "worker-src 'self'",
  "manifest-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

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
        headers: [
          { key: "Content-Security-Policy", value: cspHeader },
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
        ],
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
