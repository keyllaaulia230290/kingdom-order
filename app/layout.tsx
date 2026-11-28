import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import Snowfall from "./snowfall";
import SiteHeader from "./site-header";
import CustomerChrome from "./customer-chrome";
import SiteFooter from "./site-footer";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "AJRASTORE | Lords Mobile Service",
  description: "AJRASTORE - Order RSS, layanan bot, dan kebutuhan Lords Mobile.",
  icons: {
    icon: "/ajra-favicon.png",
    apple: "/apple-touch-icon.png",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="id"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col"><Snowfall /><SiteHeader />{children}<SiteFooter /><CustomerChrome /></body>
    </html>
  );
}
