import type { Badge } from "@sprocket/ui/lib/badges";

// Explore's projects, which staff pick by hand (ADR 0089).

export const SHELVES = [
  { value: "game", label: "Games" },
  { value: "app", label: "Apps" },
] as const;
export type Shelf = (typeof SHELVES)[number]["value"];

export const MAX_SUMMARY = 160;

export interface ShownProject {
  id: string;
  name: string;
  maker: string;
  /** Whether other people can see the maker's profile. */
  profile: boolean;
  badge: Badge | null;
  updated: string;
  likes: number;
}

export interface ShownPick extends ShownProject {
  shelf: Shelf;
  summary: string;
  featured: boolean;
}

/** For staff, who also see the ones that nobody else does. */
export interface ManagedPick {
  id: string;
  shelf: Shelf;
  summary: string;
  featured: boolean;
  /** Null when it isn't shared or the studio didn't answer. */
  name: string | null;
  state: "shown" | "unlisted" | "gone" | "unknown";
}

export interface PickForm {
  /** A link or an id. */
  link: string;
  shelf: Shelf;
  summary: string;
  featured: boolean;
}
