import { readCloudType, type SaveProblem } from "@sprocket/course";
import { and, db, desc, eq, isNotNull, ne, or, sql } from "void/db";
import { storage } from "void/storage";
import { cloudProject } from "../../db/schema.ts";
import type { Signed } from "../account/session.ts";
import { bump, CLOUD_FULL, CLOUD_OFF, fitsBudget, spend } from "./budget.ts";
import { expectLoose, fileOf, newFile, settleLoose } from "./files.ts";
import { readOrigin } from "./origin.ts";
import { fits, itFits, whyFull } from "./room.ts";
import { stopSharing, stopTeamSharing } from "./shares.ts";
import {
  fail,
  mayManage,
  NO_STORE,
  person,
  PROJECT_ID,
  reply,
  spaceOf,
  type Space,
} from "./spaces.ts";
import { trashProject } from "./trash.ts";

// Server only: `/api/x/sprocket.cloud/projects/<project>`, a signed-in person's projects in Sprocket
// Cloud, and `teams/<team>/projects/<project>`, the ones in a team they're in (ADR 0106).

const HOUR = 60 * 60 * 1000;
export const UPLOAD_LIMITS = { bytes: 50 * 1024 * 1024, perHour: 60, name: 200 };

type Row = typeof cloudProject.$inferSelect;

const CHANGED =
  "This project changed on another device, so it wasn't replaced. Refresh Sprocket, then upload it again to keep both versions.";
const CHANGED_IN_TEAM = "Someone else saved this project, so it wasn't replaced.";
const GONE = "This project isn't in the team anymore.";
const GONE_MINE = "This project isn't in Sprocket Cloud anymore.";
const MOVED = "This project was moved. Refresh Sprocket, then save it again.";
export const NOT_THERE = "That project isn't in Sprocket Cloud.";
export const NOT_YOURS =
  "Only the people who manage this team and the person who added this project can do that.";

const problem = (error: string, status: number, kind: SaveProblem) =>
  fail(error, status, { problem: kind });

/** Counts one request against `limit` an hour for `key`; true once it's past. */
export async function overLimit(key: string, limit: number) {
  return (await bump(key, Math.floor(Date.now() / HOUR))) > limit;
}

export const placeOf = (space: Pick<Space, "id">, projectId: string) =>
  and(eq(cloudProject.userId, space.id), eq(cloudProject.projectId, projectId));

export async function rowOf(space: Pick<Space, "id">, projectId: string): Promise<Row | undefined> {
  const [row] = await db.select().from(cloudProject).where(placeOf(space, projectId));
  return row;
}

/** `GET /api/x/sprocket.cloud/projects`: the signed-in person's own projects, newest first. */
export async function listProjects(request: Request): Promise<Response> {
  if (request.method !== "GET") return fail("Nothing here.", 405);
  const account = await person(request);
  if (account instanceof Response) return account;
  const rows = await db
    .select({
      id: cloudProject.projectId,
      name: cloudProject.name,
      size: cloudProject.size,
      updatedAt: cloudProject.updatedAt,
    })
    .from(cloudProject)
    .where(eq(cloudProject.userId, account.userId))
    .orderBy(desc(cloudProject.updatedAt));
  return reply({ projects: rows.map((r) => ({ ...r, updatedAt: r.updatedAt.getTime() })) });
}

export async function serveProject(
  request: Request,
  projectId: string,
  teamId: string | null = null,
): Promise<Response> {
  if (!PROJECT_ID.test(projectId)) return fail("That isn't a project.", 404);
  const account = await person(request);
  if (account instanceof Response) return account;
  // Before the team is looked up, because someone can be removed from it during a long upload.
  const bytes = request.method === "POST" ? await uploadOf(request, account.userId) : null;
  if (bytes instanceof Response) return bytes;
  const space = await spaceOf(account, teamId);
  if (space instanceof Response) return space;

  if (request.method === "GET") {
    if (!(await spend("read"))) return fail(CLOUD_OFF, 503);
    const row = await rowOf(space, projectId);
    const object = row && (await storage.get(fileOf(row)));
    if (!object) return space.team ? problem(GONE, 404, "gone") : fail(NOT_THERE, 404);
    return new Response(object.body, {
      headers: {
        ...NO_STORE,
        "Content-Type": "application/octet-stream",
        "Content-Disposition": "attachment",
        "X-Content-Type-Options": "nosniff",
        "X-Updated-At": String(row.updatedAt.getTime()),
      },
    });
  }
  if (request.method === "DELETE") return remove(account, space, projectId);
  return bytes ? save(request, bytes, account, space, projectId) : fail("Nothing here.", 405);
}

async function uploadOf(request: Request, userId: string): Promise<ArrayBuffer | Response> {
  if (await overLimit(`publish:${userId}`, UPLOAD_LIMITS.perHour))
    return fail("Too many uploads. Try again in a while.", 429);
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > UPLOAD_LIMITS.bytes) return fail("That project is too big to upload.", 413);
  const bytes = await request.arrayBuffer();
  if (!bytes.byteLength) return fail("Send the project file.", 400);
  if (bytes.byteLength > UPLOAD_LIMITS.bytes)
    return fail("That project is too big to upload.", 413);
  return bytes;
}

/** To the trash, where it stays for 30 days (ADR 0107). Its link ends now. */
async function remove(account: Signed, space: Space, projectId: string): Promise<Response> {
  const row = await rowOf(space, projectId);
  if (row && !mayManage(account.userId, space, row)) return fail(NOT_YOURS, 403);
  // First, so nobody can open a project that its owner deleted if the rest fails.
  if (space.team) await stopTeamSharing(space.id, { projectId });
  else await stopSharing(account.userId, projectId);
  // For Undo.
  return reply({ ok: true, trash: await trashProject(space.id, projectId) });
}

/** Where this person moved a project, for a device that still has it at the old place. */
async function movedTo(userId: string, space: Space, projectId: string) {
  const [row] = await db
    .select({ space: cloudProject.userId, ownerId: cloudProject.ownerId })
    .from(cloudProject)
    .where(
      and(
        eq(cloudProject.projectId, projectId),
        ne(cloudProject.userId, space.id),
        or(
          eq(cloudProject.userId, userId),
          and(isNotNull(cloudProject.ownerId), eq(cloudProject.addedBy, userId)),
        ),
      ),
    )
    .limit(1);
  return row && { team: row.ownerId === null ? null : row.space };
}

const countIn = (space: Space) =>
  sql<number>`(select count(*) from ${cloudProject} where ${eq(cloudProject.userId, space.id)})`;

/** Whether one more project is allowed, for the `where` of a write. */
export const hasPlace = (space: Space) =>
  space.most === null ? sql`true` : sql`${countIn(space)} < ${space.most}`;

export const tooMany = (space: Space, userId: string) =>
  `A team can have ${space.most} projects${space.room.storage.userId === userId ? " on your plan" : " on its owner's plan"}. Delete one, or move one out of the team.`;

async function save(
  request: Request,
  bytes: ArrayBuffer,
  account: Signed,
  space: Space,
  projectId: string,
): Promise<Response> {
  const { userId } = account;
  const { searchParams } = new URL(request.url);
  const name = (searchParams.get("name") ?? "").trim().slice(0, UPLOAD_LIMITS.name) || "Untitled";
  const size = bytes.byteLength;
  const base = searchParams.get("base");
  const type = readCloudType(searchParams.get("type"));
  const saveId = (searchParams.get("save") ?? "").slice(0, 64) || null;

  // An upload only replaces the version it was made from (`base`), or its own earlier try (`save`)
  // whose answer never arrived.
  const changed = () =>
    space.team ? problem(CHANGED_IN_TEAM, 409, "changed") : fail(CHANGED, 409);
  const row = await rowOf(space, projectId);
  const retry = !!saveId && row?.save === saveId;
  if (row && !retry && String(row.updatedAt.getTime()) !== base) return changed();
  if (!row && base) {
    const moved = await movedTo(userId, space, projectId);
    if (moved) return fail(MOVED, 410, { moved });
    if (space.team) return problem(GONE, 410, "gone");
    // Deleted here or on another device, so only the person brings it back, not a save.
    if (searchParams.has("auto")) return fail(GONE_MINE, 410, { gone: true });
  }

  const except = { project: { space: space.id, id: projectId } };
  const refusal = async () => {
    if (!row && space.most !== null) {
      const [{ n } = { n: 0 }] = await db.all<{ n: number }>(sql`select ${countIn(space)} as n`);
      if (n >= space.most) return fail(tooMany(space, userId), 403);
    }
    if (await itFits(space.room, size, except)) return null;
    return fail(await whyFull(space.room, account.plan.name, userId), 403);
  };
  const refused = await refusal();
  if (refused) return refused;
  if (!(await fitsBudget(except, size))) return fail(CLOUD_FULL, 507);
  if (!(await spend("write"))) return fail(CLOUD_OFF, 503);

  const file = newFile();
  const before = row && fileOf(row);
  const files = before ? [file, before] : [file];
  await expectLoose(files);
  await storage.put(file, bytes, {
    httpMetadata: { contentType: "application/octet-stream" },
  });
  // Never the same time twice, because it's the version.
  const updatedAt = Math.max(Date.now(), (row?.updatedAt.getTime() ?? 0) + 1);
  // The version, the room, and the count are checked again here, in the statement that writes.
  const room = fits(space.room, size, except);
  const saved = row
    ? await db
        .update(cloudProject)
        .set({
          name,
          size,
          file,
          save: saveId,
          // An older studio doesn't say it.
          ...(type && { type }),
          updatedAt: new Date(updatedAt),
          uploads: sql`${cloudProject.uploads} + 1`,
        })
        .where(and(placeOf(space, projectId), eq(cloudProject.updatedAt, row.updatedAt), room))
        .returning({ id: cloudProject.projectId })
    : await db.all(sql`insert into ${cloudProject}
        (user_id, project_id, name, size, made_at, uploaded_at, uploads, updated_at, owner_id, added_by, type, file, save)
        select ${space.id}, ${projectId}, ${name}, ${size},
          ${readOrigin(searchParams, updatedAt).madeAt?.getTime() ?? null}, ${updatedAt}, 1, ${updatedAt},
          ${space.team?.ownerId ?? null}, ${space.team ? userId : null}, ${type}, ${file}, ${saveId}
        where ${room} and ${hasPlace(space)}
        on conflict do nothing
        returning project_id`);
  if (!saved.length) {
    await settleLoose(files, [file]);
    return (await refusal()) ?? changed();
  }
  await settleLoose(files, before ? [before] : []);
  return reply({ ok: true, updatedAt });
}
