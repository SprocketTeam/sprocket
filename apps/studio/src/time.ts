import { useEffect, useState } from "react";

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

export function ago(time: number, now: number) {
  const seconds = Math.round((time - now) / 1000);
  if (seconds > -45) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes > -60) return relative.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (hours > -24) return relative.format(hours, "hour");
  return relative.format(Math.round(hours / 24), "day");
}

/** "1:58:49 PM" today, "Nov 5, 1:58:49 PM" before that. Seconds tell apart quick edits. */
export function clockTime(time: number, now = Date.now()) {
  const sameDay = new Date(time).toDateString() === new Date(now).toDateString();
  return new Date(time).toLocaleString([], {
    ...(!sameDay && { month: "short", day: "numeric" }),
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
}

/** "Friday, November 6, 2026, 1:58:49 PM". */
export function fullTime(time: number) {
  return new Date(time).toLocaleString([], {
    dateStyle: "full",
    timeStyle: "medium",
  });
}

export function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
