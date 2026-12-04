"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";

const LINKS = [
  { href: "/radar", label: "Radar" },
  { href: "/#cursor", label: "Cursor" },
  { href: "/#models", label: "Models" },
  { href: "/#bots", label: "Bots" },
  { href: "/#everyday", label: "Everyday" },
];

function subscribeTheme(onChange: () => void) {
  window.addEventListener("aboutaleb-theme", onChange);
  return () => window.removeEventListener("aboutaleb-theme", onChange);
}

function themeSnapshot(): "dark" | "light" {
  return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
}

export function DeskChrome() {
  const theme = useSyncExternalStore(subscribeTheme, themeSnapshot, () => "dark" as const);
  const [clock, setClock] = useState("—");

  useEffect(() => {
    const tick = () => {
      const parts: Record<string, string> = {};
      new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Los_Angeles",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      })
        .formatToParts(new Date())
        .forEach((part) => {
          if (part.type !== "literal") parts[part.type] = part.value;
        });
      setClock(
        `${parts.year}.${parts.month}.${parts.day} · ${parts.hour}:${parts.minute} PT`,
      );
    };
    const timer = window.setInterval(tick, 30_000);
    const start = window.setTimeout(tick, 0);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(start);
    };
  }, []);

  function applyTheme(next: "dark" | "light") {
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("aboutaleb-hub-theme", next);
    } catch {
      /* the choice still applies for this view */
    }
    window.dispatchEvent(new Event("aboutaleb-theme"));
  }

  return (
    <header className="mast">
      <div className="wrap mast-row">
        <Link className="brand" href="/">
          Aboutaleb
        </Link>
        <nav className="nav" aria-label="Sections">
          {LINKS.map((link) => (
            <Link key={link.href} href={link.href}>
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="mast-tools">
          <p className="clock">{clock}</p>
          <div className="theme" role="group" aria-label="Appearance">
            <button
              type="button"
              aria-pressed={theme === "dark"}
              onClick={() => applyTheme("dark")}
            >
              Dark
            </button>
            <button
              type="button"
              aria-pressed={theme === "light"}
              onClick={() => applyTheme("light")}
            >
              Light
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
