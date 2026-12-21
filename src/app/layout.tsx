import type { Metadata } from "next";
import { Geist, Geist_Mono, Literata } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { Toaster } from "@/components/ui/sonner";
import { STORE_NAME, STORE_TAGLINE } from "@/lib/constants";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin", "cyrillic", "cyrillic-ext"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin", "cyrillic", "cyrillic-ext"],
});

// Heading serif (replaces Newsreader, which has no Cyrillic).
const literata = Literata({
  variable: "--font-literata",
  subsets: ["latin", "cyrillic", "cyrillic-ext"],
  style: ["normal", "italic"],
  axes: ["opsz"],
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
  // Default share image; products and categories set their own. Demo photo: replace before launch.
  openGraph: { siteName: STORE_NAME, locale: "mn_MN", type: "website", images: [{ url: "/placeholders/photos/cove-boucle-lounge-chair-1.jpg", alt: STORE_NAME }] },
  title: { default: `${STORE_NAME} — ${STORE_TAGLINE}`, template: `%s · ${STORE_NAME}` },
  description: STORE_TAGLINE,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="mn"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${literata.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        {/* Light theme only; provider exists so sonner never follows the OS dark mode. */}
        <ThemeProvider attribute="class" forcedTheme="light" enableSystem={false}>
          {children}
          <Toaster position="bottom-center" />
        </ThemeProvider>
      </body>
    </html>
  );
}
