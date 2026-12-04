import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";

import { WebVitals } from "@/components/performance/web-vitals";
import { Toaster } from "@/components/ui/sonner";
import { getSiteUrl } from "@/lib/site-url";

import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const siteTitle = "Ver-o-Preço - Marketplace Regional";
const siteDescription =
  "Marketplace regional simples, local, moderno e confiável focado no Pará.";

export const metadata: Metadata = {
  title: siteTitle,
  description: siteDescription,
  metadataBase: new URL(getSiteUrl()),
  openGraph: {
    title: siteTitle,
    description: siteDescription,
    locale: "pt_BR",
    siteName: "Ver-o-Preço",
    type: "website",
    images: ["/og-image.png"],
  },
  twitter: {
    card: "summary_large_image",
    title: siteTitle,
    description: siteDescription,
    images: ["/og-image.png"],
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <WebVitals />
        {children}
        <Toaster />
      </body>
    </html>
  );
}
