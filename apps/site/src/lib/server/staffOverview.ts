import { and, count, eq, gt, isNull, or } from "void/db";
import { ban, organization, user } from "../../../db/schema.ts";
import { may, type StaffAccess } from "../staff/permissions.ts";
import { reportedComments } from "./comments.ts";
import { waitingCount } from "./extensionSubmissions.ts";
import { reportedProfiles } from "./profileReports.ts";
import type { Database } from "./notify.ts";
import { waitingTexts } from "./textReview.ts";

const WEEK = 7 * 24 * 60 * 60 * 1000;

/** What waits for staff, and how many people there are. Only the numbers that someone may see are there. */
export async function staffOverview(db: Database, access: StaffAccess, now = Date.now()) {
  const users = async () => {
    const [[all], [fresh], [banned]] = await Promise.all([
      db.select({ n: count() }).from(user),
      db
        .select({ n: count() })
        .from(user)
        .where(gt(user.createdAt, new Date(now - WEEK))),
      db
        .select({ n: count() })
        .from(ban)
        .where(and(isNull(ban.liftedAt), or(isNull(ban.until), gt(ban.until, new Date(now))))),
    ]);
    return { all: all?.n ?? 0, week: fresh?.n ?? 0, banned: banned?.n ?? 0 };
  };
  const organizations = async () => {
    const [row] = await db
      .select({ n: count() })
      .from(organization)
      .where(eq(organization.status, "pending"));
    return row?.n ?? 0;
  };
  const only = <T>(allowed: boolean, get: () => Promise<T>) => (allowed ? get() : null);
  const [comments, profiles, texts, extensions, pending, people] = await Promise.all([
    only(may(access, "reports"), async () => (await reportedComments(db)).length),
    only(may(access, "reports"), async () => (await reportedProfiles(db)).length),
    only(may(access, "reports"), async () => (await waitingTexts(db)).length),
    only(may(access, "extensions"), () => waitingCount(db)),
    only(may(access, "elevated"), organizations),
    only(may(access, "users"), users),
  ]);
  return { comments, profiles, texts, extensions, organizations: pending, users: people };
}
