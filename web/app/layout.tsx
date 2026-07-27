import type { Metadata } from "next";
import { Archivo, Familjen_Grotesk, Martian_Mono } from "next/font/google";
import { brand } from "@/content/copy";
import SiteNav from "./SiteNav";
import "./globals.css";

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
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${display.variable} ${body.variable} ${mono.variable} h-full antialiased`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem("studiocast:theme");if(t==="light"||t==="dark"){document.documentElement.classList.add(t);document.documentElement.style.colorScheme=t}}catch(e){}`,
          }}
        />
      </head>
      <body className="flex min-h-full flex-col">
        <SiteNav />
        {children}
      </body>
    </html>
  );
}
