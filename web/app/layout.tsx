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

/**
 * Clerk's surfaces are chrome for this product, so they read from the product's own tokens instead of
 * a second copy of the palette: every colour here points at a custom property from `globals.css`,
 * which is what makes light and dark work with no theme switcher and no `.dark` class, because those
 * properties already flip under `prefers-color-scheme`. The modal backdrop is the one exception that
 * cannot be a neutral shade of the foreground, since in dark mode that resolves to a white scrim.
 * `theme: "simple"` drops Clerk's gradient overlay and drop shadows for the flat hairline idiom, and
 * `cssLayerName` puts Clerk's own rules in the `components` layer so the Tailwind classes below win.
 */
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
      className={`${display.variable} ${body.variable} ${mono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <ClerkProvider appearance={clerkAppearance}>
          <SiteNav />
          {children}
        </ClerkProvider>
      </body>
    </html>
  );
}
