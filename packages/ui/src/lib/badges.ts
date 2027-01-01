// Badges that elevated staff give an account.

export const BADGES = [
  { id: "team", name: "Sprocket Team" },
  { id: "verified", name: "Verified" },
] as const;
export type Badge = (typeof BADGES)[number]["id"];

export const readBadge = (value: unknown): Badge | null =>
  BADGES.find(({ id }) => id === value)?.id ?? null;
