import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import "./globals.css";
import { SessionUserProvider } from "./components/session-user";
import { ScrollbarStyles } from "./components/ScrollbarStyles";
import { AccessibilityProvider } from "./components/AccessibilityProvider";
import { InvitePopupLoader } from "./components/InvitePopupLoader";
import { MobileNavigationTutorial } from "./components/MobileNavigationTutorial";
import { OnboardingGate } from "./components/OnboardingGate";
import { MiniCloudDock } from "./components/MiniCloudDock";
import { PwaInstallPrompt } from "./components/PwaInstallPrompt";
import { NativeNotificationPermission } from "./components/NativeNotificationPermission";
import { MobileLaunchScreen } from "./components/MobileLaunchScreen";
import { PresenceConnection } from "./components/PresenceConnection";
import { DesktopCoreNavigation } from "./components/HomeSidePanels";

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  ),
  title: "Clouds Community",
  description: "Clouds Community.",
  icons: {
    icon: [
      { url: "/pwa-192x192.png?v=2", sizes: "192x192", type: "image/png" },
      { url: "/pwa-512x512.png?v=2", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/apple-touch-icon.png?v=2", sizes: "180x180", type: "image/png" },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: "#000000",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      className="h-full scroll-smooth antialiased"
      data-scroll-behavior="smooth"
    >
      <head>
        <meta charSet="utf-8" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400;0,9..40,500;0,9..40,600;0,9..40,700;0,9..40,800&family=Space+Grotesk:wght@700&family=Inter:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-full bg-[var(--bg-root)] text-[var(--text-primary)]">
        <SessionUserProvider>
          <PresenceConnection />
          <OnboardingGate />
          <AccessibilityProvider>
            <MobileLaunchScreen />
            <ScrollbarStyles />
            <DesktopCoreNavigation>{children}</DesktopCoreNavigation>
            <MiniCloudDock />
            <PwaInstallPrompt />
            <NativeNotificationPermission />
            <InvitePopupLoader />
            <Suspense fallback={null}>
              <MobileNavigationTutorial />
            </Suspense>
          </AccessibilityProvider>
        </SessionUserProvider>
      </body>
    </html>
  );
}
