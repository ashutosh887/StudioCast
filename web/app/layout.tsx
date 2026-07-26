import { ClerkProvider } from "@clerk/nextjs";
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

const clerkAppearance: React.ComponentProps<typeof ClerkProvider>["appearance"] = {
  theme: "simple",
  cssLayerName: "components",
  options: { logoPlacement: "none" },
  variables: {
    colorPrimary: "var(--primary)",
    colorPrimaryForeground: "var(--primary-foreground)",
    colorNeutral: "var(--foreground)",
    colorBackground: "var(--card)",
    colorForeground: "var(--card-foreground)",
    colorMuted: "var(--muted)",
    colorMutedForeground: "var(--muted-foreground)",
    colorInput: "var(--background)",
    colorInputForeground: "var(--foreground)",
    colorDanger: "var(--destructive)",
    colorRing: "color-mix(in srgb, var(--ring), transparent 55%)",
    colorModalBackdrop: "color-mix(in srgb, var(--panel), transparent 22%)",
    fontFamily: "var(--font-body-face)",
    fontFamilyButtons: "var(--font-body-face)",
    fontFamilyMono: "var(--font-mono-face)",
    fontWeight: { bold: 600 },
    borderRadius: "var(--radius)",
  },
  elements: {
    cardBox: "rounded-xl border-border",
    popoverBox: "rounded-xl border-border",
    headerTitle: "font-display text-[1.3125rem] font-semibold tracking-[-0.025em]",
    headerSubtitle: "text-[0.8125rem] leading-relaxed text-muted-foreground",
    formFieldLabel:
      "font-mono text-[9px] font-medium uppercase tracking-[0.16em] text-muted-foreground",
    formFieldHintText: "font-mono text-[10px] tracking-[0.04em] text-muted-foreground",
    formFieldAction: "font-mono text-[9px] uppercase tracking-[0.14em]",
    formButtonPrimary: "text-[0.8125rem] font-medium tracking-normal hover:bg-primary/85",
    formButtonReset: "text-[0.8125rem] font-medium",
    dividerLine: "bg-border",
    dividerText: "font-mono text-[9px] font-medium uppercase tracking-[0.16em]",
    socialButtonsBlockButtonText: "text-[0.8125rem] font-medium",
    otpCodeFieldInput: "font-mono tracking-normal",
    badge: "font-mono text-[9px] font-normal uppercase tracking-[0.14em]",
    footer: "bg-transparent",
    footerActionText: "text-[0.8125rem]",
    footerActionLink: "text-[0.8125rem] font-medium text-primary hover:text-primary",
    footerPagesLink: "font-mono text-[9px] uppercase tracking-[0.14em]",
    userPreviewMainIdentifier: "text-[0.875rem] font-medium",
    userPreviewSecondaryIdentifier: "font-mono text-[10px] tracking-[0.03em]",
    navbarButtonText: "text-[0.8125rem]",
    profileSectionTitleText:
      "font-mono text-[9px] font-medium uppercase tracking-[0.16em] text-muted-foreground",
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
        <ClerkProvider appearance={clerkAppearance}>
          <SiteNav />
          {children}
        </ClerkProvider>
      </body>
    </html>
  );
}
