import type { Metadata } from "next";
import { DeskChrome } from "@/components/DeskChrome";
import "./globals.css";

export const metadata: Metadata = {
  title: "Aboutaleb — personal hub",
  description:
    "Mahmoud Aboutaleb’s private desk. Tech Radar, Cursor spend, API-model spend, and Grok.",
  icons: { icon: "/favicon.svg" },
};

const themeBoot = `(function(){try{var t=localStorage.getItem("aboutaleb-hub-theme");if(t==="light"||t==="dark"){document.documentElement.setAttribute("data-theme",t);}}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-theme="dark" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBoot }} />
      </head>
      <body>
        <div className="grain" aria-hidden="true" />
        <a className="skip" href="#top">
          Skip to the desk
        </a>
        <DeskChrome />
        {children}
      </body>
    </html>
  );
}
