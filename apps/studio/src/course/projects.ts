import { and, asc, db, eq, or, sql } from "void/db";
import { lesson, lessonProgress, lessonProject, lessonVersion } from "../../db/schema.ts";
import { fail, person, reply as answer } from "../cloud/spaces.ts";
import { LESSON_BYTES, type LessonProjectReply } from "./api.ts";
import { BadRequest } from "./grade.ts";
import { mustHaveCourse, reply, type Learner } from "./serve.ts";

// Server only: someone's project in a lesson, kept in their account (ADR 0118). Only they can read or
// change it, and a parent can download it. No plan's storage stops a save, so a file has a limit.

const placeOf = (userId: string, lessonId: string) =>
  and(eq(lessonProject.userId, userId), eq(lessonProject.lessonId, lessonId));

const MAX_BASE64 = Math.ceil(LESSON_BYTES / 3) * 4;
export const TOO_BIG =
  "This lesson's project is too big to save. Delete images or sounds that you added.";
const CHANGED = "This lesson was changed somewhere else, so nothing was replaced.";

/** `GET /api/academy/projects/<lesson>`, with `?have=` for the version that's open already. */
export async function savedProject(
  { id: userId }: Learner,
  lessonId: string,
  have: number | null,
): Promise<LessonProjectReply | null> {
  const [found] = await db
    .select({
      version: lesson.version,
      startedAt: lessonProgress.startedAt,
      updatedAt: lessonProject.updatedAt,
      file: sql<
        string | null
      >`case when ${lessonProject.updatedAt} = ${have} then null else ${lessonProject.file} end`,
      savedVersion: lessonProject.version,
    })
    .from(lesson)
    .leftJoin(
      lessonProgress,
      and(eq(lessonProgress.lessonId, lesson.id), eq(lessonProgress.userId, userId)),
    )
    .leftJoin(lessonProject, placeOf(userId, lessonId))
    .where(and(eq(lesson.id, lessonId), eq(lesson.published, true)));
  if (!found) return null;
  const { version, startedAt, updatedAt, file, savedVersion } = found;
  return {
    user: userId,
    version,
    startedAt: startedAt?.getTime() ?? null,
    saved: !updatedAt ? null : file === null ? "same" : { file, updatedAt: updatedAt.getTime() },
    ...(file !== null &&
      savedVersion !== version &&
      (await startersDiffer(lessonId, savedVersion!, version)) && { changed: true }),
  };
}

/** Most new versions of a lesson only change its words. */
async function startersDiffer(lessonId: string, from: string, to: string) {
  const starters = await db
    .selectDistinct({ starter: sql<string>`json_extract(${lessonVersion.content}, '$.starter')` })
    .from(lessonVersion)
    .where(
      and(
        eq(lessonVersion.lessonId, lessonId),
        or(eq(lessonVersion.version, from), eq(lessonVersion.version, to)),
      ),
    );
  return starters.length > 1;
}

function readSave(body: Record<string, unknown>) {
  const { file, version, base, save } = body;
  const text = (value: unknown): value is string =>
    typeof value === "string" && !!value && value.length <= 64;
  if (!text(version) || !text(save) || !(base === null || Number.isSafeInteger(base)))
    throw new BadRequest("Send { file, version, base, save }.");
  // Every zip starts with "PK\3\4".
  if (typeof file !== "string" || !/^UEsDB[A-Za-z0-9+/]+={0,2}$/.test(file) || file.length % 4)
    throw new BadRequest("Send the project file.");
  const padding = file.endsWith("==") ? 2 : file.endsWith("=") ? 1 : 0;
  return {
    file,
    version,
    base: base as number | null,
    save,
    size: (file.length / 4) * 3 - padding,
  };
}

/**
 * `POST /api/academy/projects/<lesson>`. It only replaces the version it was made from (`base`), or its
 * own earlier try whose answer never arrived. The statement that writes decides, so of two at once one wins.
 */
export async function saveProject(
  learner: Learner,
  lessonId: string,
  body: Record<string, unknown>,
): Promise<Response> {
  if (body.user !== undefined && body.user !== learner.id)
    return reply({ error: "This lesson was opened with another account." }, 401);
  if (typeof body.file === "string" && body.file.length > MAX_BASE64)
    return reply({ error: TOO_BIG }, 413);
  const { base, ...values } = readSave(body);
  if (values.size > LESSON_BYTES) return reply({ error: TOO_BIG }, 413);
  const { id: userId } = learner;
  const mine = placeOf(userId, lessonId);
  const now = Date.now();
  const [saved] = await db
    .update(lessonProject)
    // Never the same time twice, because it's the version.
    .set({ ...values, updatedAt: sql`max(${now}, ${lessonProject.updatedAt} + 1)` })
    .where(
      and(
        mine,
        or(
          eq(lessonProject.save, values.save),
          base === null ? undefined : eq(lessonProject.updatedAt, new Date(base)),
        ),
      ),
    )
    .returning({ updatedAt: lessonProject.updatedAt });
  if (saved) return reply({ updatedAt: saved.updatedAt.getTime() });

  const changed = async () => {
    const [row] = await db
      .select({ updatedAt: lessonProject.updatedAt })
      .from(lessonProject)
      .where(mine);
    return reply({ error: CHANGED, updatedAt: row?.updatedAt.getTime() ?? null }, 409);
  };
  // Started over somewhere else, which deletes it.
  if (base !== null) return changed();
  const [found] = await db
    .select({ course: lesson.course })
    .from(lesson)
    .where(and(eq(lesson.id, lessonId), eq(lesson.published, true)));
  if (!found) return reply({ error: "No lesson with that name." }, 404);
  mustHaveCourse(learner, found.course);
  const [first] = await db
    .insert(lessonProject)
    .values({ userId, lessonId, ...values, updatedAt: new Date(now) })
    .onConflictDoNothing()
    .returning({ updatedAt: lessonProject.updatedAt });
  return first ? reply({ updatedAt: first.updatedAt.getTime() }) : changed();
}

/** `DELETE /api/x/sprocket.cloud/lessons/<lesson>`: Start Over on the site's Sprocket Cloud page. */
export async function startLessonOver(request: Request, lessonId: string): Promise<Response> {
  if (request.method !== "DELETE" || !lessonId) return fail("Nothing here.", 404);
  const account = await person(request);
  if (account instanceof Response) return account;
  await db.delete(lessonProject).where(placeOf(account.userId, lessonId));
  return answer({ ok: true });
}

/** Someone's lesson projects without their files, by course. A lesson that isn't published anymore keeps its name. */
export async function lessonProjects(userId: string) {
  const rows = await db
    .select({
      id: lessonProject.lessonId,
      name: lesson.title,
      open: lesson.published,
      bytes: lessonProject.size,
      updatedAt: lessonProject.updatedAt,
    })
    .from(lessonProject)
    .leftJoin(lesson, eq(lesson.id, lessonProject.lessonId))
    .where(eq(lessonProject.userId, userId))
    .orderBy(asc(lesson.position));
  return rows.map(({ name, open, updatedAt, ...row }) => ({
    ...row,
    name: name ?? row.id,
    open: !!open,
    updatedAt: updatedAt.getTime(),
  }));
}

/** The file, only for a copy of everything that an account keeps. */
export async function lessonFile(userId: string, lessonId: string) {
  const [row] = await db
    .select({ file: lessonProject.file })
    .from(lessonProject)
    .where(placeOf(userId, lessonId));
  return row && { body: Uint8Array.from(atob(row.file), (c) => c.charCodeAt(0)) };
}
