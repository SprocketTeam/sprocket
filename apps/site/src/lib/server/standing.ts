import { db, eq } from "void/db";
import { user } from "../../../db/schema.ts";
import { auth } from "./auth.ts";
import { activeBan } from "./bans.ts";
import { planFor } from "./plan.ts";

export interface Standing {
  /** May follow and like, and others may follow them. Never a child, an organization's member, or someone banned. */
  meets: boolean;
  /** May also read and write comments: only someone known to be an adult (ADR 0090). */
  comments: boolean;
}

export async function standingOf(userId: string): Promise<Standing> {
  const ban = async () => activeBan((await auth().$context).adapter, userId);
  const [[row], plan, banned] = await Promise.all([
    db.select({ ageGroup: user.ageGroup }).from(user).where(eq(user.id, userId)),
    planFor(userId),
    ban(),
  ]);
  const meets = !!row && !plan.hidden && banned?.kind !== "account";
  return { meets, comments: meets && row.ageGroup === "adult" };
}
