import { env } from "void/env";
import { allowed } from "./gate.ts";

// Organizations stay out of sight in production until `ORGANIZATIONS_OPEN` is set, except for the owner's accounts.
export function organizationsOpen(email: string | null | undefined): boolean {
  return import.meta.env.DEV || env.ORGANIZATIONS_OPEN === "true" || allowed(email);
}
