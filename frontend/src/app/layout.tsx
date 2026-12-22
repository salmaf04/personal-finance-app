import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { TransactionProvider } from "@/components/TransactionProvider";
import { I18nProvider } from "@/lib/i18n";
import { Nav } from "@/components/Nav";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Personal Finance",
  description: "Multi-currency personal finance: income, expenses, analysis and projections",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Personal Finance",
  },
  icons: { apple: "/apple-touch-icon.png" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">
        <I18nProvider>
          <TransactionProvider>
          <div className="flex min-h-screen flex-col md:flex-row">
            <Nav />
            <main className="mx-auto w-full max-w-6xl flex-1 p-4 pb-24 sm:p-6">{children}</main>
          </div>
        </TransactionProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
