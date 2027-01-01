import { env } from "void/env";

// `STAFF_EMAILS`: addresses that nobody else may use, and the way in while `staff_member` has nobody elevated.

function emails(value: unknown): string[] {
  if (typeof value !== "string") return [];
  return value
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export const staffEmails = () => emails(env.STAFF_EMAILS);

export function allowed(email: string | null | undefined): boolean {
  return !!email && staffEmails().includes(email.toLowerCase());
}
