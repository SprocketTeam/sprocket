import { courseOf, planWith, type Feature, type Lesson, type LessonKey } from "@sprocket/course";
import { env } from "cloudflare:workers";
import { and, asc, db, eq, isNotNull, sql } from "void/db";
import { lesson, lessonProgress, lessonVersion, rateLimit } from "../../db/schema.ts";
import { signedIn, SiteUnreachable } from "../account/session.ts";
import { isRecord } from "../isRecord.ts";
import type { AnswerReply, CheckReply, AcademyIndex, LessonListing, LessonReply } from "./api.ts";
import {
  answersRight,
  BadRequest,
  gradeAnswer,
  gradedAnswers,
  readProject,
  readRepo,
  runKeyChecks,
} from "./grade.ts";

// Server only: the `/api/academy` routes (ADR 0036). Every one needs a signed-in learner.

const NO_STORE = { "Cache-Control": "no-store" };

export const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: NO_STORE });

const fail = (error: string, status: number) => reply({ error }, status);

/** Requests per learner per hour. */
const LIMITS = { lesson: 120, check: 600, answer: 300, project: 600 } as const;
const HOUR = 60 * 60 * 1000;
const MAX_BODY = 1_000_000;
/** A lesson's project in base64, with room to say so itself when it's too big. */
export const MAX_SAVE_BODY = 2_000_000;

type Bucket = keyof typeof LIMITS;

async function overLimit(userId: string, bucket: Bucket) {
  const window = Math.floor(Date.now() / HOUR);
  const [row] = await db
    .insert(rateLimit)
    .values({ key: `${bucket}:${userId}`, window, count: 1 })
    .onConflictDoUpdate({
      target: rateLimit.key,
      set: {
        count: sql`case when ${rateLimit.window} = ${window} then ${rateLimit.count} + 1 else 1 end`,
        window,
      },
    })
    .returning({ count: rateLimit.count });
  return (row?.count ?? 0) > LIMITS[bucket];
}

export interface Learner {
  id: string;
  features: Feature[];
  /** On Sprocket's own team. */
  staff?: boolean;
}

/** Development always has the courses. */
const coursesOpen = () => import.meta.env.DEV || String(env.COURSES_OPEN) === "true";

/** Runs `handle` for a signed-in learner, inside their hourly limit. */
export async function asLearner(
  request: Request,
  bucket: Bucket | null,
  handle: (learner: Learner) => Promise<Response>,
): Promise<Response> {
  const origin = request.headers.get("origin");
  if (request.method !== "GET" && origin && origin !== new URL(request.url).origin)
    return fail("Not allowed from another site.", 403);
  let account;
  try {
    account = await signedIn(request);
  } catch (error) {
    if (error instanceof SiteUnreachable) return fail(error.message, 503);
    throw error;
  }
  if (!account) return fail("Sign in to start lessons.", 401);
  if (!account.staff && !coursesOpen()) return fail("The courses aren't open yet.", 403);
  if (bucket && (await overLimit(account.userId, bucket)))
    return fail("Too many requests. Try again in a while.", 429);
  try {
    return await handle({ id: account.userId, features: account.features, staff: account.staff });
  } catch (error) {
    if (error instanceof BadRequest) return fail(error.message, 400);
    if (error instanceof NeedsPlan) return fail(error.message, 403);
    throw error;
  }
}

export async function readBody(
  request: Request,
  most = MAX_BODY,
): Promise<Record<string, unknown>> {
  if (!request.headers.get("content-type")?.includes("application/json"))
    throw new BadRequest("Send JSON.");
  const text = await request.text();
  if (text.length > most) throw new BadRequest("That project is too big.");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new BadRequest("Send JSON.");
  }
  if (!isRecord(body)) throw new BadRequest("Send JSON.");
  return body;
}

const id = (value: unknown, what: string) => {
  if (typeof value !== "string" || !value || value.length > 200)
    throw new BadRequest(`Missing ${what}.`);
  return value;
};

export async function academyIndex({ id: userId, features }: Learner): Promise<AcademyIndex> {
  const rows = await db
    .select({
      id: lesson.id,
      title: lesson.title,
      summary: lesson.summary,
      group: lesson.group,
      course: lesson.course,
    })
    .from(lesson)
    .where(eq(lesson.published, true))
    .orderBy(asc(lesson.position));
  const done = await db
    .select({ id: lessonProgress.lessonId })
    .from(lessonProgress)
    .where(and(eq(lessonProgress.userId, userId), isNotNull(lessonProgress.doneAt)));
  return {
    lessons: rows.map((r): LessonListing => ({
      id: r.id,
      title: r.title,
      ...(r.summary && { summary: r.summary }),
      ...(r.group && { group: r.group }),
      ...(r.course && { course: r.course }),
    })),
    done: done.map((d) => d.id),
    features,
  };
}

interface Version {
  version: string;
  content: Lesson;
  key: LessonKey;
  course: string;
}

async function versionOf(lessonId: string, version?: string): Promise<Version | null> {
  const [row] = await db
    .select({
      version: lessonVersion.version,
      content: lessonVersion.content,
      key: lessonVersion.key,
      course: lesson.course,
    })
    .from(lessonVersion)
    .innerJoin(lesson, eq(lesson.id, lessonVersion.lessonId))
    .where(
      and(
        eq(lessonVersion.lessonId, lessonId),
        eq(lesson.published, true),
        eq(lessonVersion.version, version ?? lesson.version),
      ),
    );
  return row
    ? {
        version: row.version,
        content: JSON.parse(row.content),
        key: JSON.parse(row.key),
        course: row.course,
      }
    : null;
}

interface Progress {
  answers: Record<string, number>;
  wrong: Record<string, number>;
  passed: boolean;
  done: boolean;
}

/** A learner's progress on one version; starting a new version starts its answers over. */
async function progressOf(userId: string, lessonId: string, version: string): Promise<Progress> {
  const [row] = await db
    .select()
    .from(lessonProgress)
    .where(and(eq(lessonProgress.userId, userId), eq(lessonProgress.lessonId, lessonId)));
  const done = !!row?.doneAt;
  if (!row || row.version !== version) return { answers: {}, wrong: {}, passed: false, done };
  return {
    answers: JSON.parse(row.answers),
    wrong: JSON.parse(row.wrong),
    passed: row.passed,
    done,
  };
}

async function saveProgress(
  userId: string,
  lessonId: string,
  version: string,
  { answers, wrong, passed }: Pick<Progress, "answers" | "wrong" | "passed">,
  finished: boolean,
  checked = false,
) {
  const now = new Date();
  const values = {
    version,
    answers: JSON.stringify(answers),
    wrong: JSON.stringify(wrong),
    passed,
    updatedAt: now,
    ...(finished && { doneAt: now }),
    ...(checked && { checks: sql`${lessonProgress.checks} + 1` }),
  };
  await db
    .insert(lessonProgress)
    .values({ userId, lessonId, ...values, startedAt: now, checks: checked ? 1 : 0 })
    .onConflictDoUpdate({
      target: [lessonProgress.userId, lessonProgress.lessonId],
      set: finished
        ? { ...values, doneAt: sql`coalesce(${lessonProgress.doneAt}, ${now.getTime()})` }
        : values,
    });
}

class NeedsPlan extends Error {}

/** Lessons in a course that needs a plan are served and graded only to people who have it. */
export function mustHaveCourse(learner: Learner, courseId: string) {
  const needs = courseOf(courseId)?.requires;
  if (needs && !learner.features.includes(needs))
    throw new NeedsPlan(`This lesson is part of ${planWith(needs).name}.`);
}

export async function lessonFor(learner: Learner, lessonId: string): Promise<LessonReply | null> {
  const found = await versionOf(lessonId);
  if (!found) return null;
  mustHaveCourse(learner, found.course);
  const now = new Date();
  await db
    .insert(lessonProgress)
    .values({
      userId: learner.id,
      lessonId,
      version: found.version,
      startedAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();
  const progress = await progressOf(learner.id, lessonId, found.version);
  return {
    lesson: found.content,
    version: found.version,
    answers: gradedAnswers(found.key, progress.answers),
    done: progress.done,
  };
}

async function requested(body: Record<string, unknown>) {
  const lessonId = id(body.lesson, "lesson");
  const found = await versionOf(lessonId, id(body.version, "version"));
  if (!found) throw new BadRequest("That lesson changed. Reopen it to keep going.");
  return { lessonId, ...found };
}

export async function check(learner: Learner, body: Record<string, unknown>): Promise<CheckReply> {
  const userId = learner.id;
  const { lessonId, version, key, course } = await requested(body);
  mustHaveCourse(learner, course);
  const names =
    Array.isArray(body.checks) && body.checks.every((n) => typeof n === "string")
      ? (body.checks as string[])
      : undefined;
  const results = runKeyChecks(key, readProject(body.project), readRepo(body.repo), names);
  const progress = await progressOf(userId, lessonId, version);
  if (names) return { results, done: progress.done };
  const passed = results.every((r) => r.passed);
  const finished = passed && answersRight(key, progress.answers);
  await saveProgress(userId, lessonId, version, { ...progress, passed }, finished, true);
  return { results, done: progress.done || finished };
}

export async function answer(
  learner: Learner,
  body: Record<string, unknown>,
): Promise<AnswerReply> {
  const userId = learner.id;
  const { lessonId, version, key, course } = await requested(body);
  mustHaveCourse(learner, course);
  const step = Number(body.step);
  const choice = Number(body.choice);
  if (!Number.isInteger(step) || !Number.isInteger(choice)) throw new BadRequest("Missing choice.");
  const graded = gradeAnswer(key, step, choice);
  if (!graded) throw new BadRequest("That step has no question.");
  const progress = await progressOf(userId, lessonId, version);
  const answers = { ...progress.answers, [step]: choice };
  const passed = progress.passed || key.checks.length === 0;
  const finished = passed && answersRight(key, answers);
  // The same wrong choice twice in a row is one: someone pressed it again.
  const again = graded.correct || progress.answers[step] === choice;
  const wrong = again
    ? progress.wrong
    : { ...progress.wrong, [step]: (progress.wrong[step] ?? 0) + 1 };
  await saveProgress(userId, lessonId, version, { answers, wrong, passed }, finished);
  return { ...graded, done: progress.done || finished };
}

/**
 * A lesson's solution, only for Sprocket's own team and an approved organization's owners, admins,
 * and instructors. The account decides in development too, so running the code gives nobody more.
 */
export async function solutionFor(learner: Learner, lessonId: string): Promise<Response> {
  if (!learner.staff && !learner.features.includes("org.solutions"))
    return fail("Solutions are for teachers.", 403);
  const solution = (await versionOf(lessonId))?.key.solution;
  return solution ? reply(solution) : fail("No solution.", 404);
}
