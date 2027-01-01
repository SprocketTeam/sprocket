import { and, count, db, eq } from "void/db";
import { guardian, user } from "../../../db/schema.ts";
import { parentEmail } from "./childAccounts.ts";
import { seesTeens } from "./parentLinks.ts";
import { askStudio } from "./studio.ts";

// A parent's own account, and the children's accounts it manages (ADR 0082). Everything about one
// child goes through `getChild`, which checks the parent; what's here only asks the studio after that.

/** Whether they have a child's account, a teen's lessons, or a request for them, so the site shows them the Children page. */
export async function hasChildren(parent: {
  id: string;
  email: string;
  emailVerified: boolean;
  ageGroup?: string | null;
}): Promise<boolean> {
  if (await seesTeens(db, parent.id)) return true;
  const email = parentEmail(parent);
  if (!email) return false;
  const [row] = await db
    .select({ n: count() })
    .from(guardian)
    .innerJoin(user, eq(user.id, guardian.userId))
    .where(and(eq(guardian.email, email), eq(user.ageGroup, "child")));
  return !!row?.n;
}

export interface ChildData {
  projects: { id: string; name: string; updatedAt: number; bytes: number }[];
  /** `doneAt` is null for a lesson that isn't finished. */
  lessons: { id: string; doneAt: number | null; updatedAt: number }[];
}

/** Null when the studio doesn't answer. */
export async function childData(childId: string): Promise<ChildData | null> {
  const response = await askStudio(`child/${encodeURIComponent(childId)}`);
  return response?.ok ? ((await response.json().catch(() => null)) as ChildData | null) : null;
}

export interface TeenLesson {
  id: string;
  startedAt: number | null;
  doneAt: number | null;
  updatedAt: number;
  /** How many wrong tries, in all of its questions. */
  wrong: number;
}

/** All that a teen's parent sees. Null when the studio doesn't answer. */
export async function teenLessons(teenId: string): Promise<TeenLesson[] | null> {
  const response = await askStudio(`child/${encodeURIComponent(teenId)}/progress`);
  const body = response?.ok
    ? ((await response.json().catch(() => null)) as { lessons?: TeenLesson[] } | null)
    : null;
  return body?.lessons ?? null;
}

export interface ChildEverything {
  projects: ChildData["projects"];
  lessons: object[];
  cloudVariables: Record<string, Record<string, unknown>>;
  settings: unknown;
}

/** For the download, which a parent needs before deleting the account. */
export async function childEverything(childId: string): Promise<ChildEverything | null> {
  const response = await askStudio(`child/${encodeURIComponent(childId)}/everything`, {
    signal: AbortSignal.timeout(20_000),
  });
  return response?.ok
    ? ((await response.json().catch(() => null)) as ChildEverything | null)
    : null;
}

/** A project's ID, one in the trash, or `lesson.` and a lesson's. The studio finds which. */
const FILE_ID = /^(lesson\.)?[a-z0-9-]{1,100}$/;

const say = (message: string, status: number) =>
  new Response(message, { status, headers: { "Cache-Control": "no-store" } });

export async function childFile(childId: string, projectId: string): Promise<Response> {
  if (!FILE_ID.test(projectId)) return say("That project isn't here.", 404);
  const response = await askStudio(`child/${encodeURIComponent(childId)}/${projectId}`, {
    signal: AbortSignal.timeout(60_000),
  });
  if (response?.status === 404) return say("That project isn't here.", 404);
  if (response?.status === 429) return say("Too many downloads. Try again in a while.", 429);
  if (!response?.ok) return say("Couldn't get the project. Try again later.", 502);
  return new Response(response.body, {
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/octet-stream",
      "Content-Disposition": "attachment",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
