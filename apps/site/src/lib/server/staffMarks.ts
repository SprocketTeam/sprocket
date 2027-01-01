import { eq } from "void/db";
import { organization, user } from "../../../db/schema.ts";
import { PageError } from "../pageError.ts";
import { readBadge } from "@sprocket/ui/lib/badges";
import type { Database } from "./notify.ts";

// What only elevated staff give an account or an organization. Whoever calls these checks staff.

type Writes = Pick<Database, "update">;

export async function markUser(db: Writes, id: string, asked: Record<string, unknown>) {
  const { badge, switching } = asked;
  if (badge !== undefined && badge !== null && !readBadge(badge))
    throw new PageError(400, "Pick a badge.");
  if (switching !== undefined && typeof switching !== "boolean")
    throw new PageError(400, "Pick yes or no.");
  if (badge === undefined && switching === undefined) throw new PageError(400, "Pick what to do.");
  const changed = await db
    .update(user)
    .set({
      ...(badge !== undefined && { badge: readBadge(badge) }),
      ...(switching !== undefined && { switching }),
      updatedAt: new Date(),
    })
    .where(eq(user.id, id))
    .returning({ id: user.id });
  if (!changed.length) throw new PageError(404, "This account doesn't exist.");
}

export async function letOrganizationSwitch(db: Writes, id: string, switching: unknown) {
  if (typeof switching !== "boolean") throw new PageError(400, "Pick yes or no.");
  const changed = await db
    .update(organization)
    .set({ switching })
    .where(eq(organization.id, id))
    .returning({ id: organization.id });
  if (!changed.length) throw new PageError(404, "That organization isn't there anymore.");
}
