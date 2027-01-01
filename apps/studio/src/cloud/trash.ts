import { TRASH_DAYS } from "@sprocket/course";
import { and, db, eq, exists, inArray, lt, notExists, sql } from "void/db";
import { alias } from "void/schema-d1";
import { cloudLoose, cloudProject, cloudTrash, cloudValue } from "../../db/schema.ts";
import { fileColumn, type Files } from "./files.ts";

// Server only: deleted projects (ADR 0107). They wait here for 30 days, still count toward storage,
// and then the daily job deletes the file and the row.

type Database = Pick<typeof db, "batch" | "delete" | "insert" | "select">;
type SQL = ReturnType<typeof sql>;
type Item = typeof cloudTrash.$inferSelect;

const DAY = 24 * 60 * 60 * 1000;
export const TRASH_ID = /^[0-9a-f]{32}$/;

/** In the table's order, which `insert ... select` needs. */
const same = (from: typeof cloudProject | typeof cloudTrash) => ({
  projectId: from.projectId,
  name: from.name,
  size: from.size,
  madeAt: from.madeAt,
  uploadedAt: from.uploadedAt,
  uploads: from.uploads,
  updatedAt: from.updatedAt,
});

const one = { one: sql`1` };

/** The copy and the delete are one transaction, so a save in between can't be lost. */
async function move(where: SQL | undefined, toOwner: boolean, now: number) {
  const [gone] = await db.batch([
    db
      .insert(cloudTrash)
      .select(
        db
          .select({
            id: sql<string>`lower(hex(randomblob(16)))`.as("id"),
            userId: toOwner
              ? sql<string>`${cloudProject.ownerId}`.as("user_id")
              : cloudProject.userId,
            ...same(cloudProject),
            ownerId: toOwner ? sql<null>`null`.as("owner_id") : cloudProject.ownerId,
            addedBy: toOwner ? sql<null>`null`.as("added_by") : cloudProject.addedBy,
            type: cloudProject.type,
            file: fileColumn.as("file"),
            deletedAt: sql<Date>`${now}`.as("deleted_at"),
          })
          .from(cloudProject)
          .where(where),
      )
      .returning({ id: cloudTrash.id }),
    db.delete(cloudProject).where(where),
  ]);
  return gone;
}

/** Its ID in the trash, or null when it isn't there. */
export const trashProject = async (space: string, projectId: string, now = Date.now()) =>
  (
    await move(
      and(eq(cloudProject.userId, space), eq(cloudProject.projectId, projectId)),
      false,
      now,
    )
  )[0]?.id ?? null;

/** A deleted team's projects go to its owner's own trash, with what was in the team's. */
export async function trashTeam(teamId: string, now = Date.now()) {
  await move(eq(cloudProject.userId, teamId), true, now);
  await db
    .update(cloudTrash)
    .set({ userId: sql`${cloudTrash.ownerId}`, ownerId: null, addedBy: null })
    .where(eq(cloudTrash.userId, teamId));
}

/**
 * Puts one back where it was, as a new project when its ID is in use again. It counted toward
 * storage all along, so only a team's number of projects can stop it. False when that does.
 */
export async function restore(item: Item, most: number | null): Promise<string | false> {
  const there = await db
    .select({ id: cloudProject.projectId, name: cloudProject.name })
    .from(cloudProject)
    .where(eq(cloudProject.userId, item.userId));
  const projectId = there.some(({ id }) => id === item.projectId)
    ? crypto.randomUUID()
    : item.projectId;
  const names = new Set(there.map(({ name }) => name));
  let { name } = item;
  for (let n = 1; names.has(name); n++) name = `${item.name} (restored${n > 1 ? ` ${n}` : ""})`;
  const count = sql`(select count(*) from ${cloudProject} where ${eq(cloudProject.userId, item.userId)})`;
  const mine = eq(cloudTrash.id, item.id);
  const [back] = await db.batch([
    db
      .insert(cloudProject)
      .select(
        db
          .select({
            userId: cloudTrash.userId,
            ...same(cloudTrash),
            projectId: sql<string>`${projectId}`.as("project_id"),
            name: sql<string>`${name}`.as("name"),
            ownerId: cloudTrash.ownerId,
            addedBy: cloudTrash.addedBy,
            type: cloudTrash.type,
            file: cloudTrash.file,
            save: sql<null>`null`.as("save"),
          })
          .from(cloudTrash)
          .where(and(mine, most === null ? undefined : sql`${count} < ${most}`)),
      )
      .onConflictDoNothing()
      .returning({ id: cloudProject.projectId }),
    db
      .delete(cloudTrash)
      .where(
        and(
          mine,
          exists(db.select(one).from(cloudProject).where(eq(cloudProject.file, item.file))),
        ),
      ),
  ]);
  return back[0]?.id ?? false;
}

const other = alias(cloudTrash, "other");

/**
 * Deletes these for good: the values of someone's cloud variables, the rows, and then the files. A
 * value that changed since the project was deleted stays, because a copy on a device uses it.
 */
export async function purge(database: Database, files: Files, ids: string[], now = Date.now()) {
  if (!ids.length) return 0;
  const these = inArray(cloudTrash.id, ids);
  const [, , gone] = await database.batch([
    database.delete(cloudValue).where(
      and(
        exists(
          database
            .select(one)
            .from(cloudTrash)
            .where(
              and(
                these,
                eq(cloudTrash.userId, cloudValue.userId),
                eq(cloudTrash.projectId, cloudValue.projectId),
                sql`${cloudValue.updatedAt} <= ${cloudTrash.deletedAt}`,
              ),
            ),
        ),
        notExists(
          database
            .select(one)
            .from(cloudProject)
            .where(
              and(
                eq(cloudProject.userId, cloudValue.userId),
                eq(cloudProject.projectId, cloudValue.projectId),
              ),
            ),
        ),
        notExists(
          database
            .select(one)
            .from(other)
            .where(
              and(
                sql`${other.id} not in ${ids}`,
                eq(other.userId, cloudValue.userId),
                eq(other.projectId, cloudValue.projectId),
              ),
            ),
        ),
      ),
    ),
    // Kept until the file is gone, so a job that stops halfway leaves nothing.
    database
      .insert(cloudLoose)
      .select(
        database
          .select({ file: cloudTrash.file, createdAt: sql<Date>`${now}`.as("created_at") })
          .from(cloudTrash)
          .where(these),
      )
      .onConflictDoNothing(),
    database.delete(cloudTrash).where(these).returning({ file: cloudTrash.file }),
  ]);
  const keys = gone.map(({ file }) => file);
  if (!keys.length) return 0;
  await files.delete(keys);
  await database.delete(cloudLoose).where(inArray(cloudLoose.file, keys));
  return keys.length;
}

/** A D1 query takes 100 values at most. */
const CHUNK = 25;

/** For the daily job: one chunk of what's been here for 30 days. */
export async function purgeOld(database: Database, files: Files, now: number): Promise<number> {
  const rows = await database
    .select({ id: cloudTrash.id })
    .from(cloudTrash)
    .where(lt(cloudTrash.deletedAt, new Date(now - TRASH_DAYS * DAY)))
    .orderBy(cloudTrash.deletedAt)
    .limit(CHUNK);
  return purge(
    database,
    files,
    rows.map(({ id }) => id),
    now,
  );
}

export const untilOf = (deletedAt: Date) => deletedAt.getTime() + TRASH_DAYS * DAY;
