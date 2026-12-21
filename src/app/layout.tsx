import type { Metadata, Viewport } from "next";
import { Alexandria, Source_Code_Pro, Wix_Madefor_Text } from "next/font/google";
import { LevelCursor } from "@/components/site/LevelCursor";
import { LiftProvider } from "@/components/site/Lift";
import { Footer, Nav } from "@/components/site/Nav";
import { SmoothScroll } from "@/components/site/SmoothScroll";
import { OG_IMAGE, SITE } from "@/lib/site";
import "./globals.css";

const display = Alexandria({ subsets: ["latin"], weight: ["500", "700", "800"], variable: "--font-display" });
const body = Wix_Madefor_Text({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-body" });
const mono = Source_Code_Pro({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-mono" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: `${SITE.name} · ${SITE.tagline}`, template: `%s · ${SITE.name}` },
  description: SITE.description,
  alternates: { canonical: "/" },
  openGraph: { title: SITE.name, description: SITE.description, url: "/", siteName: SITE.name, type: "website", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", title: SITE.name, description: SITE.description, images: [OG_IMAGE.url] },
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = { themeColor: "#0bb0a9", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <body>
        <LiftProvider>
          <Nav />
          {children}
          <Footer />
        </LiftProvider>
        <SmoothScroll />
        <LevelCursor />
      </body>
    </html>
  );
}
