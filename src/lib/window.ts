export const WINDOW_DAYS = 30;

export type SpendWindow = {
  start: Date;
  end: Date;
  days: string[];
};

export function pacificDate(instant: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

/** Midnight at the start of a Pacific calendar date. */
export function pacificMidnight(isoDate: string): Date {
  const [year, month, day] = isoDate.split("-").map(Number);
  const guess = new Date(Date.UTC(year!, month! - 1, day!, 8, 0, 0));
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(guess);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? "0");
  return new Date(guess.getTime() - (hour * 60 + minute) * 60_000);
}

export function spendWindow(now = new Date()): SpendWindow {
  const today = pacificDate(now);
  const [year, month, day] = today.split("-").map(Number);
  const cursor = new Date(Date.UTC(year!, month! - 1, day!));
  const days: string[] = [];
  for (let back = WINDOW_DAYS - 1; back >= 0; back -= 1) {
    const date = new Date(cursor);
    date.setUTCDate(cursor.getUTCDate() - back);
    days.push(date.toISOString().slice(0, 10));
  }
  const start = pacificMidnight(days[0]!);
  const end = new Date(pacificMidnight(days[days.length - 1]!).getTime() + 86_400_000);
  return { start, end, days };
}

export function formatDayLabel(isoDate: string): { day: string; weekday: string } {
  const [year, month, day] = isoDate.split("-").map(Number);
  const instant = new Date(Date.UTC(year!, month! - 1, day!));
  const dayLabel = new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "2-digit",
  }).format(instant);
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "long",
  }).format(instant);
  return { day: dayLabel.replace(",", ""), weekday };
}
