import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import { FirebaseClientInit } from "@/components/pwa/FirebaseClientInit";
import { APP_CONFIG } from "@/lib/config";
import "@/styles/globals.css";

export const metadata: Metadata = {
  title: {
    default: `${APP_CONFIG.appName} — Your Daily Life Stack`,
    template: `%s · ${APP_CONFIG.shortName}`,
  },
  description: APP_CONFIG.description,
  applicationName: APP_CONFIG.appName,
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      {
        url: "/icons/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: APP_CONFIG.shortName,
  },
};

export const dynamic = "force-dynamic";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#F4D738",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen font-sans antialiased">
        <FirebaseClientInit />
        {children}
      </body>
    </html>
  );
}
