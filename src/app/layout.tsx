import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin", "latin-ext"] });

export const metadata: Metadata = {
  title: { default: "Climate Guesser", template: "%s · Climate Guesser" },
  description: "Read a city's year of temperature, wind and daylight, then pin where you think it is on the map.",
};

export const viewport: Viewport = {
  themeColor: "#14274e",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <a href="#main" className="sr-only-focusable absolute top-2 left-2 z-[100] rounded bg-ink px-3 py-2 text-white">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
