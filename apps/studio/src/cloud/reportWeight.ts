import type { ReportReason } from "@sprocket/course";

// When reports hide a shared project and email staff (ADR 0085). This is a simple version for forks.
// Sprocket's own server has a private one with the same functions (`packages/safety/vite.ts`).

const DAY = 24 * 60 * 60 * 1000;
const SEVERE: string[] = ["personal", "danger", "adult"] satisfies ReportReason[];
const HIDES = 5;

export interface WeighedReport {
  reason: string;
  /** In milliseconds. */
  at: number;
  /** The same visitor already reported this project that day. */
  repeat: boolean;
}

export const isSevere = (reason: string) => SEVERE.includes(reason);

/** What the open reports weigh, and whether they hide the project until staff look. */
export function weighReports(
  // The private one also uses the views, and when staff cleared it.
  ...[reports]: [reports: WeighedReport[], about: { views: number; cleared?: boolean; now: number }]
): { weight: number; hides: boolean } {
  const weight = reports.filter((report) => !report.repeat).length;
  return { weight, hides: weight >= HIDES };
}

export type AlertLevel = "new" | "severe" | "hidden";

export const ALERT_EVERY = DAY;

/** Whether staff get an email now. */
export const alertDue = (
  level: AlertLevel,
  { alertedAt, now }: { alertedAt: number | null; severeAt: number | null; now: number },
): boolean => level !== "new" || alertedAt === null || now - alertedAt >= ALERT_EVERY;
