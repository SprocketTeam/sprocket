/** Kept in the database, so one can be added but never renamed. */
export const NOTIFICATION_KINDS = [
  "follow",
  "like",
  "comment",
  "team-invite",
  "team-owner",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/** About a team (ADR 0106), whose ID is where a shared project's would be. */
export const isTeamKind = (kind: NotificationKind) =>
  kind === "team-invite" || kind === "team-owner";
