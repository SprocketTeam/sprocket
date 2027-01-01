import type { CommentState } from "#lib/comments/comments.ts";

/** A reported project, as the studio's `/api/reports` says it. */
export interface Reported {
  id: string;
  name: string;
  username: string;
  /** Missing from an older studio. A username can't stand in for it, because it can change hands. */
  userId?: string;
  version: number;
  /** The reason it was taken down, which can be empty. */
  removed: string | null;
  /** When reports hid it. */
  hidden: number | null;
  /** Its owner stopped sharing it while it was hidden. */
  ended: boolean;
  views: number;
  weight: number;
  /** Reports that wait, for each reason. */
  counts: Record<string, number>;
  /** Opens its file for an hour, even while it's hidden. */
  pass: string | null;
  reports: {
    reason: string;
    details: string;
    version: number;
    /** Whether that version can still be opened. */
    kept: boolean;
    /** Null when nobody was signed in. */
    reporterId: string | null;
    at: number;
    open: boolean;
    repeat: boolean;
  }[];
}

export interface ReportedOwner {
  userId: string;
  now: "sharing" | "account" | null;
  week: number | null;
  staff: boolean;
  exists: boolean;
}

export interface ProjectReport extends Omit<Reported["reports"][number], "reporterId"> {
  /** Opens the version it's about. Null when that's the shared one, or it isn't kept. */
  copy: string | null;
  reporter: { username: string; owner: ReportedOwner } | null;
}

export interface ReportedProject extends Omit<Reported, "pass" | "reports"> {
  reports: ProjectReport[];
  url: string;
  copy: string | null;
  owner: ReportedOwner | null;
}

interface ProfileSays {
  username: string;
  name: string;
  bio: string;
}

export interface ReportedProfile extends ProfileSays {
  userId: string;
  /** `said` is what the profile said, when that isn't what it says now. */
  reports: { reason: string; at: number; said: ProfileSays | null }[];
  owner: ReportedOwner | null;
}

export interface ReportedComment {
  id: string;
  username: string;
  text: string;
  state: CommentState;
  at: number;
  reports: { reason: string; at: number }[];
  /** The project it's on. */
  url: string;
  owner: ReportedOwner | null;
}
