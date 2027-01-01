import { db } from "void/db";
import { tidyUsername } from "../account/username.ts";
import { peopleOn } from "./follows.ts";
import { profileNamed } from "./profile.ts";

/**
 * What this viewer may see of someone, for their profile's page and the card over their name. Null
 * for a name that nobody has, a hidden profile, and one whose owner blocked the viewer, all alike.
 */
export async function viewProfile(typed: string, viewer: string | null) {
  const found = await profileNamed(tidyUsername(typed));
  const mine = !!found && found.userId === viewer;
  if (!found || (!found.visible && !mine)) return null;
  const people = found.hidden ? null : await peopleOn(db, viewer, found.userId);
  if (people?.gone) return null;
  return { found, mine, counts: people?.counts ?? null, relation: people?.relation ?? null };
}
