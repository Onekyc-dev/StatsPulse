import type { Metadata, Viewport } from "next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "./globals.css";
import { Sidebar } from "@/components/shell/Sidebar";
import { TopBar } from "@/components/shell/TopBar";
import { BottomNav } from "@/components/shell/BottomNav";
import { PwaRegister } from "@/components/PwaRegister";

export const metadata: Metadata = {
  title: { default: "StatsPulse", template: "%s | StatsPulse" },
  description: "Football scores, match statistics, team performance and data-driven predictions."
};

export const viewport: Viewport = {
  themeColor: "#FFFFFF",
  width: "device-width",
  initialScale: 1
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="font-sans">
        <div className="min-h-screen lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
          <Sidebar />
          <div className="min-w-0">
            <TopBar />
            <main className="pb-6">{children}</main>
            <footer className="mx-auto max-w-6xl px-4 pb-28 pt-2 text-[11px] leading-relaxed text-gray-400 sm:px-6 lg:px-8 lg:pb-12">
              StatsPulse is an independent project. It is not affiliated with, endorsed by or sponsored by any league or club. Club names and badges belong to their owners and are shown only to identify teams and competitions. Predictions are model estimates, not guarantees.
            </footer>
          </div>
        </div>
        <BottomNav />
        <PwaRegister />
        <SpeedInsights />
      </body>
    </html>
  );
}