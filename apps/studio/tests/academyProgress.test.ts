import { lessonKey, servedLesson, type Lesson } from "@sprocket/course";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { lesson, lessonProgress, lessonVersion } from "../db/schema.ts";
import type { DraftNode } from "../src/project/scriptFiles.ts";
import { memoryD1 } from "./d1.ts";
import { oneScene } from "./project.ts";

const at = vi.hoisted(() => ({
  d1: undefined as unknown,
  user: null as string | null,
  env: {} as Record<string, unknown>,
  account: {} as { staff?: boolean; features?: string[] },
}));

vi.mock("cloudflare:workers", () => ({ env: at.env, waitUntil: () => {} }));
vi.mock("../src/account/session.ts", () => ({
  SiteUnreachable: class extends Error {},
  signedIn: async () => at.user && { userId: at.user, features: [], ...at.account },
}));
vi.mock("void/db", async (actual) => {
  const real = await actual<typeof import("void/db")>();
  const db = new Proxy({}, { get: (_, key) => Reflect.get(real.createDb(at.d1 as never), key) });
  return { ...real, db };
});

const { answer, asLearner, check, academyIndex, lessonFor, readBody, reply, solutionFor } =
  await import("../src/course/serve.ts");
const { db } = await import("void/db");

const showing = (text: string) => {
  const label: DraftNode = { id: "l", type: "Label", name: "Sign", props: { text }, children: [] };
  return oneScene({ id: "root", type: "Container", name: "App", props: {}, children: [label] });
};
const QUIZ: Lesson = {
  id: "quiz",
  title: "Quiz",
  starter: showing("Closed"),
  steps: [{ title: "Pick", question: { prompt: "Which?", choices: ["A", "B"], answer: 1 } }],
  checks: [
    {
      name: "It's open",
      steps: [{ do: "expect", node: "Sign", prop: "text", toBe: "Open" }],
    },
  ],
};
const CLAIMS = {
  done: true,
  passed: true,
  doneAt: 1,
  results: [{ passed: true }],
  answers: { 0: 1 },
};

const post = async (route: typeof check | typeof answer, body: object) => {
  const request = new Request("http://studio.test/api/academy/check", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ lesson: "quiz", version: "v1", ...body }),
  });
  const response = await asLearner(request, null, async (learner) =>
    reply(await route(learner, await readBody(request))),
  );
  return { status: response.status, data: (await response.json()) as { done?: boolean } };
};
const finished = async (id: string) => (await academyIndex({ id, features: [] })).done;

beforeEach(async () => {
  at.d1 = memoryD1();
  at.user = "ada";
  at.account = {};
  const now = new Date(1000);
  await db.insert(lesson).values({
    id: "quiz",
    course: "core",
    position: 0,
    title: "Quiz",
    version: "v1",
    updatedAt: now,
  });
  await db.insert(lessonVersion).values({
    lessonId: "quiz",
    version: "v1",
    content: JSON.stringify(servedLesson(QUIZ)),
    key: JSON.stringify(lessonKey(QUIZ)),
    createdAt: now,
  });
});

test("only a full passing check and a right answer finish a lesson", async () => {
  const open = { project: showing("Open") };
  expect((await post(check, open)).data.done).toBe(false);
  expect((await post(answer, { step: 0, choice: 0 })).data.done).toBe(false);
  expect(await finished("ada")).toEqual([]);
  expect((await post(answer, { step: 0, choice: 1 })).data.done).toBe(true);
  expect(await finished("ada")).toEqual(["quiz"]);
  expect(await finished("grace")).toEqual([]);
});

test("what a request claims about progress is ignored", async () => {
  expect((await post(check, { ...CLAIMS, project: showing("Closed") })).data.done).toBe(false);
  expect((await post(answer, { ...CLAIMS, step: 0, choice: 1 })).data.done).toBe(false);
  expect(await finished("ada")).toEqual([]);
});

test("running some of the checks, or none, never counts as passing", async () => {
  await post(answer, { step: 0, choice: 1 });
  const project = showing("Open");
  expect((await post(check, { project, checks: ["It's open"] })).data.done).toBe(false);
  expect((await post(check, { project, checks: [] })).data.done).toBe(false);
  expect(await finished("ada")).toEqual([]);
});

test("a version that was never published can't be graded, and no account means no progress", async () => {
  expect((await post(check, { version: "easy", project: showing("Open") })).status).toBe(400);
  at.user = null;
  expect((await post(check, { project: showing("Open") })).status).toBe(401);
});

test("a lesson keeps when it was first opened, and how many times all its checks ran", async () => {
  const learner = { id: "ada", features: [] };
  await lessonFor(learner, "quiz");
  const row = async () => (await db.select().from(lessonProgress))[0]!;
  const { startedAt } = await row();
  expect(startedAt!.getTime()).toBeGreaterThan(Date.now() - 60_000);
  await post(check, { project: showing("Closed") });
  await post(check, { project: showing("Open"), checks: ["It's open"] });
  await post(check, { project: showing("Open") });
  await lessonFor(learner, "quiz");
  expect(await row()).toMatchObject({ startedAt, checks: 2, passed: true });
});

test("only staff and people who teach get a solution, also in development", async () => {
  const ask = async () => {
    const request = new Request("http://studio.test/api/academy/solution/quiz");
    const response = await asLearner(request, null, (learner) => solutionFor(learner, "quiz"));
    return { status: response.status, text: await response.text() };
  };
  const SOLUTION = { schema: 1, name: "The answer" };
  await db
    .update(lessonVersion)
    .set({ key: JSON.stringify({ ...lessonKey(QUIZ), solution: SOLUTION }) });
  const refused = await ask();
  expect(refused.status).toBe(403);
  expect(refused.text).not.toContain("The answer");
  at.account = { features: ["academy.extra"] };
  expect((await ask()).status).toBe(403);
  for (const account of [{ staff: true }, { features: ["org.solutions"] }]) {
    at.account = account;
    expect(JSON.parse((await ask()).text)).toEqual(SOLUTION);
  }
  at.user = null;
  expect((await ask()).status).toBe(401);
});

test("nothing a learner gets has an answer, an explanation, or a hidden step", async () => {
  await db.update(lessonVersion).set({
    content: JSON.stringify(servedLesson({ ...QUIZ, solution: { secret: 1 } })),
  });
  const text = JSON.stringify([
    await academyIndex({ id: "ada", features: [] }),
    await lessonFor({ id: "ada", features: [] }, "quiz"),
  ]);
  for (const word of ["solution", "secret", '"answer"', "explain"])
    expect(text).not.toContain(word);
});

test("in production, only staff can use the courses until they open", async () => {
  vi.stubEnv("DEV", false);
  const status = async () =>
    (
      await asLearner(new Request("http://studio.test/api/academy"), null, async (learner) =>
        reply(await academyIndex(learner)),
      )
    ).status;
  at.user = "ana";
  at.account = {};
  expect(await status()).toBe(403);
  at.account = { staff: true };
  expect(await status()).toBe(200);
  at.account = {};
  at.env.COURSES_OPEN = true;
  expect(await status()).toBe(200);
  delete at.env.COURSES_OPEN;
  vi.unstubAllEnvs();
});

test("wrong choices are counted for each question, and the right one isn't", async () => {
  const wrong = async () => {
    const [row] = await db.select().from(lessonProgress);
    return JSON.parse(row!.wrong) as unknown;
  };
  await post(answer, { step: 0, choice: 0 });
  // The same button pressed again isn't another try.
  await post(answer, { step: 0, choice: 0 });
  expect(await wrong()).toEqual({ 0: 1 });
  await post(answer, { step: 0, choice: 1 });
  expect(await wrong()).toEqual({ 0: 1 });
  await post(check, { project: showing("Open") });
  expect(await wrong()).toEqual({ 0: 1 });
});
