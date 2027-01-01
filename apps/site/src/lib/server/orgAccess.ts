import { planIncludes, planOf, type OrgRole } from "@sprocket/course";
import { and, eq, isNotNull, sql, type db } from "void/db";
import { getTableConfig, type SQLiteColumn, type SQLiteTable } from "void/schema-d1";
import { member, orgDomain, organization, ssoProvider } from "../../../db/schema.ts";
import { roleOf } from "../account/org.ts";
import { runs, teaches } from "../organizations/managed.ts";
import { PageError } from "../pageError.ts";

// Who may do what in an organization (ADR 0109). Everything takes the database first, so tests run it in Node.

export type OrgDatabase = Pick<
  typeof db,
  "all" | "batch" | "delete" | "insert" | "select" | "update"
>;

export type Org = typeof organization.$inferSelect;

/** One value for a whole list, because a D1 query takes 100 at most. */
export const among = (column: SQLiteColumn, ids: string[]) =>
  sql`${column} in (select value from json_each(${JSON.stringify(ids)}))`;

type Values<T extends SQLiteTable> = { [K in keyof T["$inferInsert"]]?: unknown };

/**
 * `insert ... select`, for a batch, with a condition or a list after the values. Drizzle can't put its
 * own `run` in a D1 batch, and wants every column.
 */
export const insertFrom = <T extends SQLiteTable>(
  db: Pick<OrgDatabase, "insert">,
  table: T,
  values: Values<T>,
  rest: ReturnType<typeof sql>,
) => {
  const given = new Map(
    Object.entries(values).map(([key, value]) => [table[key as keyof T] as unknown, value]),
  );
  const row = getTableConfig(table).columns.map((column) => {
    const value = given.has(column) ? given.get(column) : (column.default ?? null);
    return value === null ? sql`null` : sql`${typeof value === "boolean" ? Number(value) : value}`;
  });
  return db.insert(table).select(sql`select ${sql.join(row, sql`, `)} ${rest}`);
};

export async function membership(
  db: Pick<OrgDatabase, "select">,
  organizationId: string,
  userId: string,
): Promise<{ org: Org; role: OrgRole } | null> {
  const [row] = await db
    .select({ org: organization, role: member.role })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(and(eq(member.organizationId, organizationId), eq(member.userId, userId)));
  return row ? { org: row.org, role: roleOf(row.role) } : null;
}

/** The same answer for an organization that isn't theirs and one that doesn't exist. */
export async function mustBeIn(db: OrgDatabase, organizationId: string, userId: string) {
  const found = await membership(db, organizationId, userId);
  if (!found) throw new PageError(404, "There's no organization here.");
  return found;
}

export async function mustRun(db: OrgDatabase, organizationId: string, userId: string) {
  const found = await mustBeIn(db, organizationId, userId);
  if (!runs(found.role)) throw new PageError(403, "Only the organization's admins can do this.");
  return found;
}

export async function mustTeach(db: OrgDatabase, organizationId: string, userId: string) {
  const found = await mustBeIn(db, organizationId, userId);
  if (!teaches(found.role))
    throw new PageError(403, "Only the organization's instructors and admins can do this.");
  return found;
}

export function mustBeApproved(org: Org) {
  if (org.status !== "approved")
    throw new PageError(403, "This works after the organization is approved.");
}

export const givesCourses = (org: Pick<Org, "plan" | "status">) =>
  org.status === "approved" && planIncludes(planOf(org.plan), "academy.extra");

export const domainOf = (email: string) => email.slice(email.lastIndexOf("@") + 1).toLowerCase();

/** `domain` itself, or under it. */
export const within = (host: string, domain: string) =>
  host === domain || host.endsWith(`.${domain}`);

/** Every domain that an organization proved is its own. */
export async function verifiedDomains(db: Pick<OrgDatabase, "select">, organizationId?: string) {
  const [own, single] = await Promise.all([
    db
      .select({ domain: orgDomain.domain })
      .from(orgDomain)
      .where(
        and(
          isNotNull(orgDomain.verifiedAt),
          organizationId === undefined ? undefined : eq(orgDomain.organizationId, organizationId),
        ),
      ),
    db
      .select({ domain: ssoProvider.domain })
      .from(ssoProvider)
      .where(
        and(
          eq(ssoProvider.domainVerified, true),
          organizationId === undefined ? undefined : eq(ssoProvider.organizationId, organizationId),
        ),
      ),
  ]);
  return [
    ...new Set(
      [...own, ...single]
        .flatMap(({ domain }) => domain.split(","))
        .map((domain) => domain.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
}
