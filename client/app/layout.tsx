import type { Metadata } from "next";
import { Inter, Noto_Sans_Devanagari, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";
import { themeInitScript } from "@/lib/theme";

// DineMitra: Inter for UI text, Noto Sans Devanagari for Hindi, one font everywhere.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});
const devanagari = Noto_Sans_Devanagari({
  variable: "--font-devanagari",
  subsets: ["devanagari"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  // not preloaded: the browser fetches it only when Hindi text is actually on screen
  // (unicode-range), instead of every English visitor downloading ~120 KB first
  preload: false,
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  preload: false, // only used for codes in the owner screens
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:1994";
const description =
  "DineMitra — QR table ordering, kitchen orders and billing for restaurants and cafés.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "DineMitra | QR Table Ordering for Restaurants",
    template: "%s | DineMitra",
  },
  description,
  manifest: "/manifest.webmanifest",
  openGraph: {
    type: "website",
    siteName: "DineMitra",
    title: "DineMitra | QR Table Ordering for Restaurants",
    description,
  },
  twitter: {
    card: "summary",
    title: "DineMitra | QR Table Ordering for Restaurants",
    description,
  },
};

const structuredData = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "DineMitra",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Windows, Linux, Docker",
  description,
  url: "https://github.com/Raktim94/nodedr-pos",
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "USD",
  },
  publisher: {
    "@type": "Organization",
    name: "Nodedr Infotech Private Limited",
    url: "https://www.nodedr.com",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="light"
      suppressHydrationWarning
      className={`${inter.variable} ${devanagari.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
