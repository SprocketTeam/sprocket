import type { OrgRole } from "@sprocket/course";

// Accounts that an organization manages (ADR 0109): what the server and the pages agree on.

/** What someone agrees to when they join with an account of their own. Change it when `JoinNotice` says something new. */
export const JOIN_NOTICE = "2026-12-31";

/** Whether an account that the organization made can become a personal one when its time ends. */
export const LEAVING = ["allowed", "request", "off"] as const;
export type Leaving = (typeof LEAVING)[number];

export const APPROVERS = ["admins", "instructors"] as const;
export type Approvers = (typeof APPROVERS)[number];

export const GRACE_DAYS = 90;
/** A request that nobody answered keeps the account for this long after that. */
export const UNANSWERED_DAYS = 30;

export const readLeaving = (value: unknown): Leaving => LEAVING.find((l) => l === value) ?? "off";
export const readApprovers = (value: unknown): Approvers =>
  value === "instructors" ? "instructors" : "admins";

/** The more open one of what counted when they left and what counts now, so nobody loses what they were told. */
export function openest(then: string | null, now: string | null): Leaving {
  const found = [then, now].filter((l) => l !== null).map(readLeaving);
  return LEAVING.find((l) => found.includes(l)) ?? "allowed";
}

export const teaches = (role: OrgRole) => role !== "member";
export const runs = (role: OrgRole) => role === "owner" || role === "admin";

export const MOST_NEW_ACCOUNTS = 100;
export const MOST_GROUPS = 40;
