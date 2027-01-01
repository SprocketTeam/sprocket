import type { StaffNeed } from "./permissions.ts";

const NEEDS: Record<string, StaffNeed> = {
  week: "bans",
  ban: "bans",
  lift: "bans",
  "parent-email": "bans",
  "close-sign-ups": "elevated",
  "open-sign-ups": "elevated",
  "remove-comment": "reports",
  "keep-comment": "reports",
  "dismiss-profile": "reports",
  username: "reports",
  remove: "reports",
  dismiss: "reports",
  restore: "reports",
};

/** What someone needs for one of the staff pages' forms. One that isn't here is only for elevated ones. */
export const needOf = (action: string | undefined): StaffNeed =>
  Object.hasOwn(NEEDS, action ?? "") ? NEEDS[action!]! : "elevated";
