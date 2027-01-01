// What a profile page shows (ADR 0077). Never an email or a picture from Google or GitHub, and a name only for an adult who turned it on.

export const MAX_BIO = 160;

export const COLORS = {
  gray: "bg-neutral-600",
  red: "bg-red-600",
  orange: "bg-orange-600",
  green: "bg-emerald-600",
  blue: "bg-blue-600",
  purple: "bg-violet-600",
  pink: "bg-pink-600",
};
export type ProfileColor = keyof typeof COLORS;

export interface Profile {
  color: ProfileColor;
  bio: string;
  /** Null until they choose, which is on for a full account and off for a teen's. */
  shown: boolean | null;
  /** Whether it lists the projects they share. Off until they turn it on. */
  projects: boolean;
  /** Whether it shows their name. Only for an account that's 18 or older, and off until they turn it on. */
  named: boolean;
}

/** Reads a saved or sent profile, leaving out anything that isn't one. */
export function readProfile(value: unknown): Profile {
  const { color, bio, shown, projects, named } = (
    value && typeof value === "object" ? value : {}
  ) as Record<string, unknown>;
  return {
    color:
      typeof color === "string" && Object.hasOwn(COLORS, color) ? (color as ProfileColor) : "gray",
    bio: typeof bio === "string" ? bio.replace(/\s+/g, " ").trim().slice(0, MAX_BIO) : "",
    shown: typeof shown === "boolean" ? shown : null,
    projects: projects === true,
    named: named === true,
  };
}

export const isShown = (profile: Profile, teen: boolean) => profile.shown ?? !teen;
