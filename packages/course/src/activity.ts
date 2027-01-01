// Views of shared projects (ADR 0116): what the studio counts and the site shows.

/** The days that Activity can show at once. Each is compared with as many days before it. */
export const ACTIVITY_DAYS = [7, 28, 90] as const;
export type ActivityDays = (typeof ACTIVITY_DAYS)[number];

export const readActivityDays = (value: unknown): ActivityDays =>
  ACTIVITY_DAYS.find((days) => days === Number(value)) ?? 28;

const DAY = 24 * 60 * 60 * 1000;

/** A day in UTC, as its number since 1970. */
export const dayOf = (time: number) => Math.floor(time / DAY);
export const timeOfDay = (day: number) => day * DAY;

/** One of someone's shared projects. */
export interface SharedViews {
  id: string;
  name: string;
  /** Only a public one has it. */
  number?: number;
  /** Every view since it was first shared. */
  views: number;
  /** Views of each day that had some, for the days asked for and as many before. */
  days: [day: number, views: number][];
}
