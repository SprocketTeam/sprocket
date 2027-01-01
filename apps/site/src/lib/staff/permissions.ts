// What staff may do. The server checks it, and the pages only show what someone has.

const SUPPORT = ["reports", "users"] as const;
const ADMIN = [...SUPPORT, "bans", "news", "extensions", "courses"] as const;

export type StaffPermission = (typeof ADMIN)[number];

/** Everything else is only for elevated ones: organizations, Explore, sign-ups, and who is staff. */
export type StaffNeed = StaffPermission | "elevated";

export const STAFF_ROLES = [
  {
    value: "elevated",
    label: "Elevated Admin",
    description: "Everything, with organizations, Explore, sign-ups, and staff",
  },
  {
    value: "admin",
    label: "Admin",
    description: "Reports, users, bans, news, extensions, and courses before they're out",
  },
  { value: "support", label: "Support", description: "Reports and users" },
] as const;
export type StaffRole = (typeof STAFF_ROLES)[number]["value"];

export interface StaffAccess {
  role: StaffRole;
}

const ALLOWED: Record<StaffRole, readonly StaffNeed[]> = {
  elevated: ["elevated", ...ADMIN],
  admin: ADMIN,
  support: SUPPORT,
};

export const may = (access: StaffAccess | null, need: StaffNeed): boolean =>
  !!access && ALLOWED[access.role].includes(need);

export const readRole = (value: unknown): StaffRole | null =>
  STAFF_ROLES.find((role) => role.value === value)?.value ?? null;
