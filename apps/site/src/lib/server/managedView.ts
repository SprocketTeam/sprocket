import { and, eq, gt } from "void/db";
import { childRequest, passkey, user } from "../../../db/schema.ts";
import { managedOf, nextStep, type Step } from "./managed.ts";
import { within, domainOf, type OrgDatabase } from "./orgAccess.ts";

const day = (at: Date | null) => at?.toISOString() ?? null;

/** What someone's Account page says about the organization that manages it, or did until lately. */
export async function managedView(
  db: Pick<OrgDatabase, "select">,
  me: string,
  childrenOpen: boolean,
  now = Date.now(),
) {
  const row = await managedOf(db, me);
  if (!row) return null;
  const coursesUntil =
    row.courses && row.deleteAt && row.deleteAt.getTime() > now ? day(row.deleteAt) : null;
  if (row.personalAt)
    return coursesUntil
      ? { kind: "left" as const, organization: row.organizationName, coursesUntil }
      : null;
  if (row.origin === "personal")
    return {
      kind: "own" as const,
      organization: row.organizationName,
      organizationId: row.organizationId!,
      endsAt: day(row.endsAt),
    };
  const [[person], keys, [asked]] = await Promise.all([
    db.select({ ageGroup: user.ageGroup, email: user.email }).from(user).where(eq(user.id, me)),
    db.select({ name: passkey.name }).from(passkey).where(eq(passkey.userId, me)),
    db
      .select({ email: childRequest.email })
      .from(childRequest)
      .where(and(eq(childRequest.userId, me), gt(childRequest.expiresAt, new Date(now)))),
  ]);
  return {
    kind: "made" as const,
    organization: row.organizationName,
    rule: row.rule,
    /** An admin said yes. */
    approved: row.request === "approved",
    step: nextStep(row, person!.ageGroup, now) as Step,
    endsAt: day(row.endsAt),
    leftAt: day(row.leftAt),
    deletedAt: row.deleted === null ? null : new Date(row.deleted).toISOString(),
    coursesUntil,
    personalEmail: row.personalEmail,
    passkeys: keys.map(({ name }) => name || "Passkey"),
    /** The parent or guardian who was asked, until they answer. */
    parentAsked: asked?.email ?? null,
    childrenOpen,
  };
}

export type ManagedView = NonNullable<Awaited<ReturnType<typeof managedView>>>;

export const onOneOf = (email: string, domains: string[]) =>
  domains.some((domain) => within(domainOf(email), domain));
