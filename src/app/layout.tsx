import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, JetBrains_Mono, Plus_Jakarta_Sans, Baloo_2 } from "next/font/google";
import Script from "next/script";
import HapticsProvider from "@/components/haptics-provider";
import MemePreloader from "@/components/meme-preloader";
import PwaRegister from "@/components/pwa-register";
import "./globals.css";

const displayFont = Barlow_Condensed({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
});

const bodyFont = Plus_Jakarta_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const monoFont = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

const memeFont = Baloo_2({
  variable: "--font-meme",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
});

export const metadata: Metadata = {
  title: "SmashTrack | Courtside Scorebook",
  description: "Mobile-first badminton sessions, doubles teams, individual betting pairs, and court settlements.",
  applicationName: "SmashTrack",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "SmashTrack",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#FAF5E8",
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${displayFont.variable} ${bodyFont.variable} ${monoFont.variable} ${memeFont.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        {/* Sets the saved (or system) theme before first paint so dark mode never flashes light. */}
        <Script id="theme-boot" strategy="beforeInteractive">
          {`try{var t=localStorage.getItem("smashtrack:theme");if(!t&&matchMedia("(prefers-color-scheme: dark)").matches)t="dark";if(t==="dark")document.documentElement.dataset.theme="dark"}catch(e){}`}
        </Script>
        {/* The install prompt fires once, early; keep it so an Install button can use it any time later. */}
        <Script id="install-capture" strategy="beforeInteractive">
          {`window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__installPrompt=e;window.dispatchEvent(new Event("smashtrack:installable"))})`}
        </Script>
        <PwaRegister />
        <HapticsProvider />
        <MemePreloader />
        {children}
      </body>
    </html>
  );
}
