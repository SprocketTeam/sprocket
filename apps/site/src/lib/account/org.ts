import { ORG_ROLE_NAMES, ORG_ROLES, type OrgRole } from "@sprocket/course";

export interface Person {
  id: string;
  role: string;
  userId: string;
  user: { name: string; email: string };
  /** The account was theirs before they joined. Only admins hear these three. */
  own: boolean;
  endsAt: string | null;
  /** The organization made the account, and nobody can sign in to it yet. */
  noSignIn: boolean;
}

export interface Invite {
  id: string;
  /** Null for one made with a username. */
  email: string | null;
  /** Null for one with an email, and for someone they can't look up anymore. */
  username: string | null;
  role: string | null;
  status: string;
  expiresAt: string;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  status?: unknown;
  domain: string | null;
  seats: number | null;
  members: Person[];
  invitations: Invite[];
}

export const roleOf = (value: string | null | undefined): OrgRole =>
  ORG_ROLES.find((role) => role === value) ?? "member";

export const roleOptions = (allowOwner: boolean) =>
  ORG_ROLES.filter((role) => allowOwner || role !== "owner").map((role) => ({
    value: role,
    label: ORG_ROLE_NAMES[role],
  }));
