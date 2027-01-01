// Shared projects (ADR 0066): what the studio, the site, and the player agree on.

/**
 * Who can open a shared project (ADR 0102): people signed in to Sprocket, anyone with its link, or
 * everyone. A public one has a number, and can be on a profile and on Explore.
 */
export const SHARE_AUDIENCES = ["members", "link", "public"] as const;
export type ShareAudience = (typeof SHARE_AUDIENCES)[number];

export const readAudience = (asked: unknown, was: ShareAudience = "link"): ShareAudience =>
  SHARE_AUDIENCES.find((audience) => audience === asked) ?? was;

/** In the address of a public project. The first one ever is 1. */
export const PUBLIC_NUMBER = /^[1-9]\d{0,8}$/;

export const SHARE_ID = /^[2-9a-z]{20}$/;

/** What people with the link may do besides play it (ADR 0075). */
export interface ShareAccess {
  /** See the blocks and code. */
  blocks: boolean;
  /** Make a copy in the studio, which shows the blocks too. */
  copies: boolean;
  /** Show it on other sites. */
  embeds: boolean;
}

export const FULL_SHARE_ACCESS: ShareAccess = { blocks: true, copies: true, embeds: true };

/** The access someone asked for, keeping what it was for anything they left out. */
export function readShareAccess(asked: unknown, was: ShareAccess = FULL_SHARE_ACCESS): ShareAccess {
  const given: Partial<Record<keyof ShareAccess, unknown>> =
    asked && typeof asked === "object" ? asked : {};
  const pick = (key: keyof ShareAccess) =>
    typeof given[key] === "boolean" ? given[key] : was[key];
  const blocks = pick("blocks");
  return { blocks, copies: blocks && pick("copies"), embeds: pick("embeds") };
}

/** A line about the project, under it on its page. */
export const MOST_TAGLINE = 300;

/** A shared project as its maker's profile lists it. */
export interface ListedProject {
  id: string;
  /** In its address, because only public ones are listed. */
  number: number;
  name: string;
  updatedAt: number;
}

/** What the studio tells only the site's server about a shared project that visitors can open. */
export interface ShareForSite {
  /** Its owner's account. */
  userId: string;
  /** Whether the owner lets people comment (ADR 0090). */
  comments: boolean;
}

/** Asks for a shared project's file to look at. A plain link can't send it. */
export const SHARE_VIEW_HEADER = "x-sprocket-view";

export const SHARE_LIMITS = {
  /** Shares and updates, for one account. */
  perHour: 30,
  /** Changes to what visitors may do, for one account. */
  accessPerHour: 120,
  /** Opens, for one visitor. A whole class can share an address. */
  opensPerHour: 600,
  reportsPerHour: 10,
  details: 1000,
  /** Reports kept waiting for one project, for each reason. */
  openReports: 50,
  /** More views than this change nothing about how much a report weighs (ADR 0085). */
  views: 1000,
};

/** Games that run on our server (ADR 0067). Past Cloudflare's 400,000 GB-seconds a month (about 880 hours of matches), a month costs at least $12.50 more. */
export const MATCHES = {
  hoursPerMonth: 200,
  /** The most of them one project can use. */
  oneProject: 1 / 4,
  leaseMinutes: 10,
};

/** The ids are in saved reports, so one can be added but never renamed. `ask` is what staff can't do without. */
export const REPORT_REASONS = [
  { id: "language", name: "It has swearing or other rude words", ask: null },
  { id: "bullying", name: "It's bullying or hateful", ask: null },
  { id: "personal", name: "It shows someone's personal information", ask: null },
  { id: "danger", name: "It threatens someone, or encourages self-harm", ask: null },
  { id: "adult", name: "It has inappropriate, gory, or very violent content", ask: null },
  {
    id: "scam",
    name: "It asks for passwords or money, or it pretends to be something else",
    ask: null,
  },
  {
    id: "copied",
    name: "It uses someone else's work without permission",
    ask: "Whose work is it, and where is the original?",
  },
  { id: "username", name: "Someone's username is rude, or gives away who they are", ask: null },
  { id: "other", name: "Something else", ask: "What's wrong with it?" },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]["id"];
