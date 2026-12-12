import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Montserrat } from "next/font/google";
import "./globals.css";
import { SessionProvider } from "next-auth/react";
import { ThemeProvider } from "next-themes";
import { Toaster } from "sonner";

const inter = localFont({
  src: "/fonts/InterVF.ttf",
  variable: "--font-inter",
  weight: "100 200 300 400 500 600 700 800 900",
  display: "swap",
});

const spaceGrotesk = localFont({
  src: "/fonts/SpaceGroteskVF.ttf",
  variable: "--font-space-grotesk",
  weight: "300 400 500 700",
  display: "swap",
});

const montserrat = Montserrat({
  subsets: ["latin"],
  variable: "--font-montserrat",
  weight: ["400", "700"],
  display: "swap", // Optional: improves loading experience
});

// viewport-fit=cover lets the assistant pad its input bar above the iPhone home indicator.
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export const metadata: Metadata = {
  title: "Pyramide Immobilier",
  description: "Des biens immobiliers, des solutions sur mesure",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" suppressHydrationWarning className="!scroll-smooth">
      <head>
        {/* Preload LCP image for faster discovery */}
        <link
          rel="preload"
          href="/pyramide-img.jpg"
          as="image"
          fetchPriority="high"
        />
        {/* Preconnect to external domains */}
        <link rel="preconnect" href="https://res.cloudinary.com" />
        <link rel="dns-prefetch" href="https://res.cloudinary.com" />
      </head>
      <SessionProvider>
        <body
          className={`${montserrat.variable} ${montserrat.className} ${inter.className} ${spaceGrotesk.variable} montserrat tracking-wide antialiased`}
        >
          <ThemeProvider
            attribute="class"
            defaultTheme="system"
            enableSystem
            disableTransitionOnChange
          >
            {children}
            <Toaster position="bottom-center" richColors closeButton />
          </ThemeProvider>
        </body>
      </SessionProvider>
    </html>
  );
}
