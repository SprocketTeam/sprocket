import { and, db, eq, inArray, lt, or, sql } from "void/db";
import { storage } from "void/storage";
import { cloudLoose, cloudProject, cloudTrash } from "../../db/schema.ts";

// Server only: a cloud project's files. Each save writes a new one and the row says which counts, so
// the database alone decides who wins. `cloud_loose` has the ones that a save could leave behind.

type Database = Pick<typeof db, "delete" | "insert" | "select">;
export type Files = Pick<typeof storage, "delete">;

/** A row without a file is from before they were kept, when the key said whose it is. */
export const fileOf = (row: { file: string | null; userId: string; projectId: string }) =>
  row.file ?? `projects/${row.userId}/${row.projectId}.sprocket`;

/** The same, in a query. */
export const fileColumn = sql<string>`coalesce(${cloudProject.file}, 'projects/' || ${cloudProject.userId} || '/' || ${cloudProject.projectId} || '.sprocket')`;

/** Under no account's name, because a project can move to a team and outlive an account. */
export const newFile = () => `cloud/${crypto.randomUUID()}.sprocket`;

export async function expectLoose(files: string[], now = Date.now()) {
  await db
    .insert(cloudLoose)
    .values(files.map((file) => ({ file, createdAt: new Date(now) })))
    .onConflictDoUpdate({ target: cloudLoose.file, set: { createdAt: new Date(now) } });
}

/** `unused` are deleted, and none of `files` can be left behind anymore. */
export async function settleLoose(files: string[], unused: string[]) {
  for (const file of unused) await storage.delete(file);
  await db.delete(cloudLoose).where(inArray(cloudLoose.file, files));
}

const DAY = 24 * 60 * 60 * 1000;
const CHUNK = 50;

/** Which of these files a project or something in the trash still has. */
async function usedOf(database: Database, files: string[]): Promise<Set<string>> {
  const list = JSON.stringify(files);
  const among = (file: unknown) => sql`${file} in (select value from json_each(${list}))`;
  const [projects, trash] = await Promise.all([
    database.select({ file: fileColumn }).from(cloudProject).where(among(fileColumn)),
    database.select({ file: cloudTrash.file }).from(cloudTrash).where(among(cloudTrash.file)),
  ]);
  return new Set([...projects, ...trash].map(({ file }) => file));
}

/** For the daily job: files that a save left behind when it stopped halfway. */
export async function dropLoose(database: Database, files: Files, now: number): Promise<number> {
  const rows = await database
    .select({ file: cloudLoose.file })
    .from(cloudLoose)
    // A day, so a save that is still running is never taken for one that stopped.
    .where(lt(cloudLoose.createdAt, new Date(now - DAY)))
    .limit(CHUNK);
  if (!rows.length) return 0;
  const all = rows.map(({ file }) => file);
  const used = await usedOf(database, all);
  const unused = all.filter((file) => !used.has(file));
  if (unused.length) await files.delete(unused);
  await database.delete(cloudLoose).where(inArray(cloudLoose.file, all));
  return rows.length;
}

/**
 * In a team that someone owns, or what they added themselves to a team of the organization that lets
 * them take a copy (ADR 0109).
 */
const theirs = (userId: string, organizationId?: string | null) =>
  or(
    eq(cloudProject.ownerId, userId),
    organizationId
      ? and(eq(cloudProject.ownerId, organizationId), eq(cloudProject.addedBy, userId))
      : undefined,
  );

/** The file of a project in someone's own space, or in a team where it's theirs to take. */
export async function cloudFile(
  userId: string,
  projectId: string,
  teamId?: string,
  organizationId?: string | null,
) {
  const [row] = await db
    .select()
    .from(cloudProject)
    .where(
      and(
        eq(cloudProject.projectId, projectId),
        eq(cloudProject.userId, teamId ?? userId),
        teamId === undefined ? undefined : theirs(userId, organizationId),
      ),
    );
  return row && storage.get(fileOf(row));
}

/** The file of something in someone's own trash, or in the trash of a team that they own. */
export async function trashFile(userId: string, id: string) {
  const [row] = await db
    .select({ file: cloudTrash.file })
    .from(cloudTrash)
    .where(
      and(eq(cloudTrash.id, id), or(eq(cloudTrash.userId, userId), eq(cloudTrash.ownerId, userId))),
    );
  return row && storage.get(row.file);
}

/** For a copy of everything someone has: what's in their trash, and what's theirs in teams. */
export async function alsoKept(userId: string, organizationId?: string | null) {
  const [trash, teamProjects] = await Promise.all([
    db
      .select({
        id: cloudTrash.id,
        name: cloudTrash.name,
        bytes: cloudTrash.size,
        deletedAt: cloudTrash.deletedAt,
      })
      .from(cloudTrash)
      .where(or(eq(cloudTrash.userId, userId), eq(cloudTrash.ownerId, userId))),
    db
      .select({
        id: cloudProject.projectId,
        team: cloudProject.userId,
        name: cloudProject.name,
        updatedAt: cloudProject.updatedAt,
        bytes: cloudProject.size,
      })
      .from(cloudProject)
      .where(theirs(userId, organizationId)),
  ]);
  return { trash, teamProjects };
}

/** Every file of someone's own space or of a team, with the trash. The rows stay. */
export async function deleteFilesOf(space: string) {
  const [projects, trash] = await Promise.all([
    db.select({ file: fileColumn }).from(cloudProject).where(eq(cloudProject.userId, space)),
    db.select({ file: cloudTrash.file }).from(cloudTrash).where(eq(cloudTrash.userId, space)),
  ]);
  const files = [...projects, ...trash].map(({ file }) => file);
  // R2 deletes up to 1,000 at a time.
  for (let i = 0; i < files.length; i += 1000) await storage.delete(files.slice(i, i + 1000));
}

/** Everything stored in someone's own name from before `newFile`, except what a team has now. */
export async function deleteOldFiles(userId: string) {
  let cursor: string | undefined;
  do {
    const page = await storage.list({ prefix: `projects/${userId}/`, cursor });
    const keys = page.objects.map((object: { key: string }) => object.key);
    const used = await usedOf(db, keys);
    const unused = keys.filter((key: string) => !used.has(key));
    if (unused.length) await storage.delete(unused);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
}
