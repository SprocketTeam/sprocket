import { orgFeatures, planOf, type Feature, type Plan } from "@sprocket/course";
import { and, db, eq } from "void/db";
import { managedAccount, member, organization, user } from "../../../db/schema.ts";
import { isChild } from "./childAccounts.ts";

// Server only. Someone has their own plan and the plans of the approved organizations they're in.
export interface AccountPlan {
  /** The plan with the most room, shown as theirs. */
  plan: Plan;
  /** Through any of their plans. */
  features: Feature[];
  /**
   * Their age is known only to an organization, which may have members under 13 (ADR 0049), or they
   * just left one and the account isn't personal yet (ADR 0109).
   */
  vouchedFor: boolean;
  /** Under 13, with a parent who allowed the account (ADR 0079). */
  child: boolean;
  /** Either one: nobody else sees anything of theirs. */
  hidden: boolean;
}

export async function planFor(userId: string): Promise<AccountPlan> {
  const [mine] = await db
    .select({ plan: user.plan, ageGroup: user.ageGroup })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  const orgs = await db
    .select({ plan: organization.plan, role: member.role })
    .from(member)
    .innerJoin(organization, eq(member.organizationId, organization.id))
    .where(and(eq(member.userId, userId), eq(organization.status, "approved")));
  const [left] = await db
    .select({
      leftAt: managedAccount.leftAt,
      deleteAt: managedAccount.deleteAt,
      personalAt: managedAccount.personalAt,
      courses: managedAccount.courses,
    })
    .from(managedAccount)
    .where(eq(managedAccount.userId, userId));
  const personal = planOf(mine?.plan);
  const plans = [personal, ...orgs.map((row) => planOf(row.plan))];
  const vouchedFor =
    orgs.some((row) => row.role === "member") || (!!left?.leftAt && !left.personalAt);
  const keepsCourses = !!left?.courses && (left.deleteAt?.getTime() ?? 0) > Date.now();
  const child = isChild(mine);
  return {
    plan: plans.reduce((best, plan) =>
      plan.limits.storageMb > best.limits.storageMb ? plan : best,
    ),
    features: [
      ...new Set([
        ...personal.features,
        ...orgs.flatMap((row) => orgFeatures(planOf(row.plan), row.role)),
        ...(keepsCourses ? (["academy.extra"] as const) : []),
      ]),
    ],
    vouchedFor,
    child,
    hidden: vouchedFor || child,
  };
}
