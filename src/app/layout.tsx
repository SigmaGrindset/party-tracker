import type { Metadata, Viewport } from "next";
import { Alegreya_Sans, Grenze, Grenze_Gotisch } from "next/font/google";
import { Scene } from "@/ui/Scene";
import { Sprites } from "@/ui/Sprites";
import "./globals.css";

const title = Grenze_Gotisch({ subsets: ["latin", "latin-ext"], weight: "600", variable: "--font-title" });
const head = Grenze({ subsets: ["latin", "latin-ext"], weight: ["500", "600"], variable: "--font-head" });
const text = Alegreya_Sans({ subsets: ["latin", "latin-ext"], weight: ["400", "500", "700"], variable: "--font-text" });

export const metadata: Metadata = {
  title: "Party Tracker",
  description: "Your spell slots, hit dice and abilities, right where you left them.",
};

export const viewport: Viewport = { themeColor: "#0B0A22", viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${title.variable} ${head.variable} ${text.variable}`}>
      <body>
        <Sprites />
        <Scene />
        {children}
      </body>
    </html>
  );
}
