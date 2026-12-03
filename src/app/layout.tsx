import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tech Radar — news threads",
  description:
    "Private tech news tracker that aggregates third-party coverage into tag-based threads.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
