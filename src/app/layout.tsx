import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import { Providers } from "./providers";
import { DisclaimerFooter } from "@/components/layout/disclaimer-footer";
import { KeyboardShortcuts } from "@/components/layout/keyboard-shortcuts";
import { OnboardingModal } from "@/components/onboarding-modal";
import { TrafficTracker } from "@/components/traffic-tracker";

const inter = Inter({ subsets: ["latin"] });

const title = "DeepPuts — AI bear theses and stocks to short";
const description = "AI-scored bear theses on stocks and crypto, found in earnings, SEC filings and market news. See the bear case, conviction score and price moves.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: title, template: `%s — ${SITE_NAME}` },
  description,
  openGraph: { title, description, siteName: SITE_NAME, type: "website" },
  twitter: { card: "summary_large_image", title, description },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className={inter.className} suppressHydrationWarning>
        <Providers>
          <KeyboardShortcuts />
          <OnboardingModal />
          <TrafficTracker />
          {children}
          <DisclaimerFooter />
        </Providers>
      </body>
    </html>
  );
}
