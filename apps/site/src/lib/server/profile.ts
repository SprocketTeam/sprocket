import { db, eq } from "void/db";
import * as schema from "../../../db/schema.ts";
import { readBadge, type Badge } from "@sprocket/ui/lib/badges";
import { isShown, readProfile, type Profile } from "../profile/profile.ts";
import { auth } from "./auth.ts";
import { activeBan } from "./bans.ts";
import { planFor } from "./plan.ts";
import { parsedProfile as parsed, publicName } from "./publicName.ts";
import { checker } from "./textModel.ts";
import * as reviews from "./textReview.ts";

const banned = async (userId: string) =>
  (await activeBan((await auth().$context).adapter, userId))?.kind === "account";

export interface FoundProfile extends Profile {
  userId: string;
  username: string;
  /** Null unless they're an adult and show it. */
  name: string | null;
  badge: Badge | null;
  teen: boolean;
  /** Known to be 18 or older, which is what it takes to show a name. */
  adult: boolean;
  joined: Date;
  /** Whether other people can see it. */
  visible: boolean;
  /** A child or an organization's member can't have a public one (ADRs 0049 and 0079). */
  hidden: boolean;
}

async function find(where: ReturnType<typeof eq>): Promise<FoundProfile | null> {
  const [row] = await db
    .select({
      userId: schema.user.id,
      username: schema.user.username,
      name: schema.user.name,
      ageGroup: schema.user.ageGroup,
      joined: schema.user.createdAt,
      profile: schema.user.profile,
      badge: schema.user.badge,
    })
    .from(schema.user)
    .where(where);
  if (!row?.username) return null;
  const teen = row.ageGroup === "teen";
  const profile = readProfile(parsed(row.profile));
  const hidden = (await planFor(row.userId)).hidden || (await banned(row.userId));
  return {
    ...profile,
    // Only a full account has one, so a teen isn't asked to write about themselves in public.
    bio: teen || hidden ? "" : profile.bio,
    userId: row.userId,
    username: row.username,
    name: hidden ? null : publicName({ ...row, id: row.userId }),
    badge: readBadge(row.badge),
    teen,
    adult: row.ageGroup === "adult" && !hidden,
    named: profile.named && row.ageGroup === "adult" && !hidden,
    joined: row.joined,
    visible: !hidden && isShown(profile, teen),
    hidden,
  };
}

/** Whether other people can see this account's profile, and whether it lists projects. */
export async function profileShown(userId: string, hidden: boolean) {
  if (hidden || (await banned(userId))) return { shown: false, projects: false };
  const [row] = await db
    .select({ ageGroup: schema.user.ageGroup, profile: schema.user.profile })
    .from(schema.user)
    .where(eq(schema.user.id, userId));
  const profile = readProfile(parsed(row?.profile ?? null));
  return { shown: !!row && isShown(profile, row.ageGroup === "teen"), projects: profile.projects };
}

export const profileNamed = (username: string) => find(eq(schema.user.username, username));
export const profileOf = (userId: string) => find(eq(schema.user.id, userId));

export async function saveProfile(
  userId: string,
  profile: Pick<Profile, "color" | "shown" | "projects" | "named">,
) {
  await reviews.saveLook(db, userId, profile);
}

/** `approved` is the bio that people see now. */
export const saveBio = (userId: string, bio: string, approved: string) =>
  reviews.saveBio(userId, bio, approved, checker);

/** The bio that waits for staff or that they refused. Only for the person who wrote it. */
export const bioReviewOf = (userId: string) => reviews.bioReviewOf(db, userId);
