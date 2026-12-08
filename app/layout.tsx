import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import ConditionalChrome from "./conditional-chrome";
import ConditionalFooter from "./conditional-footer";
import CookieConsent from "./cookie-consent";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "AJRAGAMING | Lords Mobile Service",
  description: "AJRAGAMING - Order RSS, layanan bot, dan kebutuhan Lords Mobile.",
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
      <body className="min-h-full flex flex-col"><ConditionalChrome />{children}<ConditionalFooter /><CookieConsent /></body>
    </html>
  );
}
