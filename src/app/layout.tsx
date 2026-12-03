import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const syne = localFont({
  src: "../fonts/Syne-latin.woff2",
  variable: "--font-syne",
  weight: "500 800",
  display: "swap",
});

const figtree = localFont({
  src: "../fonts/Figtree-latin.woff2",
  variable: "--font-figtree",
  weight: "400 700",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Tech Radar — news threads",
  description:
    "Private tech news tracker that aggregates third-party coverage into tag-based threads.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${syne.variable} ${figtree.variable} h-full antialiased`}
    >
      <body className="relative min-h-full flex flex-col">{children}</body>
    </html>
  );
}
