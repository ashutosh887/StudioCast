import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata } from "next";
import { Archivo, Familjen_Grotesk, Martian_Mono } from "next/font/google";
import { brand } from "@/content/copy";
import SiteNav from "./SiteNav";
import "./globals.css";

/**
 * Pocket FM sets its own type in PP Supply Sans over Lab Grotesque, neither of which is licensable
 * here. Familjen Grotesk comes from Letters from Sweden, the foundry behind Lab Grotesque, so the
 * display voice stays in that lineage; Archivo carries body text at small sizes; Martian Mono is a
 * wide technical mono reserved for things that are actual measurements, where digits must align.
 */
const display = Familjen_Grotesk({
  variable: "--font-display-face",
  subsets: ["latin"],
});

const body = Archivo({
  variable: "--font-body-face",
  subsets: ["latin"],
});

const mono = Martian_Mono({
  variable: "--font-mono-face",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: brand.title,
  description: brand.tagline,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const content = (
    <html
      lang="en"
      className={`${display.variable} ${body.variable} ${mono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <SiteNav />
        {children}
      </body>
    </html>
  );
  // Clerk wraps the app only when its key is set; otherwise the dashboard uses the dev-login fallback.
  return process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ? (
    <ClerkProvider>{content}</ClerkProvider>
  ) : (
    content
  );
}
