import type { OrgStatus } from "@sprocket/course";

/** An approved one says nothing, because that's how they're meant to be. */
export const STATUS_TEXT: Record<Exclude<OrgStatus, "approved">, string> = {
  pending: "In Review",
  suspended: "Suspended",
};

export const statusOf = (value: unknown): OrgStatus =>
  value === "approved" || value === "suspended" ? value : "pending";

// Pages under `/organizations` that an organization's address would hide behind.
const RESERVED_SLUGS = ["new", "review"];
export const slugTaken = (slug: unknown) =>
  typeof slug === "string" && RESERVED_SLUGS.includes(slug.toLowerCase());

// At most 36 characters, so the DNS name for checking the domain fits in 63.
export const slugify = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);

/** `example.org`, from what someone typed: an address, an email or a domain. */
export function cleanDomain(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^.*@/, "")
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");
}

export const DOMAIN_PATTERN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;

/** The provider id for an organization's single sign-on, one per organization. */
export const providerIdFor = (slug: string) => `org-${slug}`;
