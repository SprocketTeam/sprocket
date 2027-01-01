import { db, desc, eq } from "void/db";
import { cloudValue, lessonProgress } from "../../db/schema.ts";
import { CLOUD_OFF, spend } from "../cloud/budget.ts";
import { alsoKept, cloudFile, trashFile } from "../cloud/files.ts";
import { overLimit } from "../cloud/projects.ts";
import { TRASH_ID } from "../cloud/trash.ts";
import { lessonFile, lessonProjects } from "../course/projects.ts";
import { recentCloudProjects } from "./plan.ts";
import { syncedSettings } from "./settingsStore.ts";

// Server only: what a child keeps in the studio, for the parent who manages the account (ADR 0082).

const PROJECT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Before a lesson's ID, where a project's would be. */
const LESSON = "lesson.";
const FILES_PER_HOUR = 600;

const headers = { "Cache-Control": "no-store" };
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers });

/** `/api/shared/child/<user>`, and `/<project>` for one project's file, or `/progress` for a teen's lessons. Only for the site's server, which checks the parent. */
export async function serveChildData(
  request: Request,
  userId: string,
  projectId?: string,
): Promise<Response> {
  if (request.method !== "GET" || !userId) return reply({ error: "Nothing here." }, 404);
  if (projectId === "everything") return serveEverythingOf(userId);
  if (projectId === "progress") return serveProgress(userId);
  if (projectId !== undefined) return serveFile(userId, projectId);
  const [projects, lessons] = await Promise.all([
    recentCloudProjects(userId, 1000),
    db
      .select({
        id: lessonProgress.lessonId,
        doneAt: lessonProgress.doneAt,
        updatedAt: lessonProgress.updatedAt,
      })
      .from(lessonProgress)
      .where(eq(lessonProgress.userId, userId))
      .orderBy(desc(lessonProgress.updatedAt)),
  ]);
  return reply({
    projects,
    lessons: lessons.map(({ id, doneAt, updatedAt }) => ({
      id,
      doneAt: doneAt?.getTime() ?? null,
      updatedAt: updatedAt.getTime(),
    })),
  });
}

/** For the parent of a teen, who sees this and nothing else. Never add projects, answers, or settings. */
async function serveProgress(userId: string): Promise<Response> {
  const rows = await db
    .select({
      id: lessonProgress.lessonId,
      startedAt: lessonProgress.startedAt,
      doneAt: lessonProgress.doneAt,
      updatedAt: lessonProgress.updatedAt,
      wrong: lessonProgress.wrong,
    })
    .from(lessonProgress)
    .where(eq(lessonProgress.userId, userId))
    .orderBy(desc(lessonProgress.updatedAt));
  return reply({
    lessons: rows.map(({ id, startedAt, doneAt, updatedAt, wrong }) => ({
      id,
      startedAt: startedAt?.getTime() ?? null,
      doneAt: doneAt?.getTime() ?? null,
      updatedAt: updatedAt.getTime(),
      wrong: Object.values(JSON.parse(wrong) as Record<string, number>).reduce((a, n) => a + n, 0),
    })),
  });
}

/** What Download Everything has, without the shares and GitHub that a child's account can't have. */
async function serveEverythingOf(userId: string): Promise<Response> {
  const [projects, { trash }, lessons, inLessons, values, settings] = await Promise.all([
    recentCloudProjects(userId, 100_000),
    alsoKept(userId),
    db.select().from(lessonProgress).where(eq(lessonProgress.userId, userId)),
    lessonProjects(userId),
    db.select().from(cloudValue).where(eq(cloudValue.userId, userId)),
    syncedSettings(userId),
  ]);
  const cloudVariables: Record<string, Record<string, unknown>> = {};
  for (const { projectId, key, value } of values)
    (cloudVariables[projectId] ??= {})[key] = JSON.parse(value);
  return reply({
    // A parent gets what's in the trash too, because Sprocket still has it.
    projects: [
      ...projects,
      ...trash.map(({ id, name, bytes, deletedAt }) => ({
        id,
        name: `${name} (trash)`,
        bytes,
        updatedAt: deletedAt.getTime(),
      })),
      ...inLessons.map(({ id, name, bytes, updatedAt }) => ({
        id: LESSON + id,
        name: `${name} (lesson)`,
        bytes,
        updatedAt,
      })),
    ],
    lessons: lessons.map(({ lessonId, version, answers, wrong, passed, doneAt, updatedAt }) => ({
      lesson: lessonId,
      version,
      answers: JSON.parse(answers) as unknown,
      wrongAnswers: JSON.parse(wrong) as unknown,
      passed,
      doneAt,
      updatedAt,
    })),
    cloudVariables,
    settings,
  });
}

async function serveFile(userId: string, projectId: string): Promise<Response> {
  const gone = () => reply({ error: "That project isn't in Sprocket Cloud." }, 404);
  const trashed = TRASH_ID.test(projectId);
  const lesson = projectId.startsWith(LESSON) && projectId.slice(LESSON.length);
  if (!trashed && !lesson && !PROJECT_ID.test(projectId)) return gone();
  if (await overLimit(`child-file:${userId}`, FILES_PER_HOUR))
    return reply({ error: "Too many downloads. Try again in a while." }, 429);
  if (!(await spend("read"))) return reply({ error: CLOUD_OFF }, 503);
  const object = await (lesson
    ? lessonFile(userId, lesson)
    : (trashed ? trashFile : cloudFile)(userId, projectId));
  if (!object) return gone();
  return new Response(object.body, {
    headers: {
      ...headers,
      "Content-Type": "application/octet-stream",
      "Content-Disposition": "attachment",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
