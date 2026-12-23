import type { Metadata, Viewport } from "next";
import { Header } from "@/components/Header";
import { HoverCard } from "@/components/HoverCard";
import "./globals.css";

export const metadata: Metadata = {
  title: "Bhatkanti | Day plans for Pune and PCMC",
  description: "Pick places in Pune and PCMC and get the best order, with opening hours, traffic and food breaks.",
};
export const viewport: Viewport = { themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Header />
        {children}
        <HoverCard />
      </body>
    </html>
  );
}
