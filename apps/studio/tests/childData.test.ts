import { beforeEach, expect, test, vi } from "vite-plus/test";
import { cloudProject, cloudValue, lessonProgress } from "../db/schema.ts";
import { memoryD1 } from "./d1.ts";

const at = vi.hoisted(() => ({
  files: new Map<string, string>(),
  env: {} as Record<string, unknown>,
  d1: undefined as unknown,
}));

vi.mock("cloudflare:workers", () => ({ env: at.env, waitUntil: () => {} }));
vi.mock("void/storage", () => ({
  storage: {
    get: async (key: string) => {
      const text = at.files.get(key);
      return text === undefined ? null : { body: text };
    },
  },
}));
vi.mock("../src/account/session.ts", () => ({ siteAccount: async () => ({ user: null }) }));
vi.mock("void/db", async (actual) => {
  const real = await actual<typeof import("void/db")>();
  const db = new Proxy({}, { get: (_, key) => Reflect.get(real.createDb(at.d1 as never), key) });
  return { ...real, db };
});

const { serveShared } = await import("../src/cloud/shares.ts");
const { db, eq } = await import("void/db");

const SECRET = "only-for-this-test";
const MINE = "11111111-1111-4111-8111-111111111111";
const YOURS = "22222222-2222-4222-8222-222222222222";
const ask = (path: string, secret: string | null = SECRET, method = "GET") =>
  serveShared(
    new Request(`http://studio.test/api/shared/${path}`, {
      method,
      ...(secret !== null && { headers: { "x-sprocket-apps-secret": secret } }),
    }),
    path,
  );

beforeEach(async () => {
  for (const name of Object.keys(at.env)) delete at.env[name];
  at.env.APPS_SECRET = SECRET;
  at.d1 = memoryD1();
  at.files = new Map([
    [`projects/kid/${MINE}.sprocket`, "mine"],
    [`projects/other/${YOURS}.sprocket`, "yours"],
  ]);
  const updatedAt = new Date(2000);
  for (const [userId, projectId, lessonId] of [
    ["kid", MINE, "score"],
    ["other", YOURS, "types"],
  ] as const) {
    await db
      .insert(cloudProject)
      .values({ userId, projectId, name: `${userId}'s game`, size: 4, updatedAt });
    await db
      .insert(cloudValue)
      .values({ userId, projectId, key: "$cloud:best", value: "7", updatedAt });
    await db.insert(lessonProgress).values({
      userId,
      lessonId,
      version: "v-secret",
      answers: '{"0":3}',
      passed: true,
      doneAt: new Date(1000),
      updatedAt,
    });
  }
  await db
    .insert(lessonProgress)
    .values({ userId: "kid", lessonId: "lists", version: "v", updatedAt: new Date(3000) });
});

test("gives one child's projects and lessons, and only the facts", async () => {
  expect(await (await ask("child/kid")).json()).toEqual({
    projects: [{ id: MINE, name: "kid's game", type: null, bytes: 4, updatedAt: 2000 }],
    lessons: [
      { id: "lists", doneAt: null, updatedAt: 3000 },
      { id: "score", doneAt: 1000, updatedAt: 2000 },
    ],
  });
});

test("a teen's parent gets lesson progress, and nothing else", async () => {
  await db
    .update(lessonProgress)
    .set({ wrong: '{"0":2,"4":1}', startedAt: new Date(500) })
    .where(eq(lessonProgress.lessonId, "score"));
  const response = await ask("child/kid/progress");
  expect(response.headers.get("cache-control")).toBe("no-store");
  // Exactly this: a project, an answer, or a setting here would reach a teen's parent.
  expect(await response.json()).toEqual({
    lessons: [
      { id: "lists", startedAt: null, doneAt: null, updatedAt: 3000, wrong: 0 },
      { id: "score", startedAt: 500, doneAt: 1000, updatedAt: 2000, wrong: 3 },
    ],
  });
  expect(await (await ask("child/nobody/progress")).json()).toEqual({ lessons: [] });
  expect((await ask("child/kid/progress", null)).status).toBe(404);
  expect((await ask("child/kid/progress", SECRET, "POST")).status).toBe(404);
});

test("gives a project's file, but not another account's", async () => {
  const file = await ask(`child/kid/${MINE}`);
  expect(await file.text()).toBe("mine");
  expect(file.headers.get("cache-control")).toBe("no-store");
  expect(file.headers.get("access-control-allow-origin")).toBeNull();
  for (const path of [YOURS, "nope", "..", ""])
    expect((await ask(`child/kid/${path}`)).status, path).toBe(404);
});

test("answers only the site's server, and only GET", async () => {
  for (const path of ["child/kid", `child/kid/${MINE}`]) {
    for (const secret of [null, "", "only-for-this-tesT"])
      expect((await ask(path, secret)).status).toBe(404);
    expect((await ask(path, SECRET, "POST")).status).toBe(404);
  }
  expect((await ask("child/")).status).toBe(404);
});

test("stops with Sprocket Cloud, and after too many files", async () => {
  at.env.CLOUD_STORAGE_OFF = "true";
  expect((await ask(`child/kid/${MINE}`)).status).toBe(503);
  delete at.env.CLOUD_STORAGE_OFF;
  for (let i = 1; i < 600; i++) await ask(`child/kid/${MINE}`);
  expect((await ask(`child/kid/${MINE}`)).status).toBe(429);
});

test("everything has the child's cloud variables and settings, and nobody else's", async () => {
  const response = await ask("child/kid/everything");
  expect(response.status).toBe(200);
  const body = (await response.json()) as Record<string, unknown>;
  expect(body.cloudVariables).toEqual({ [MINE]: { "$cloud:best": 7 } });
  expect(body).toHaveProperty("settings");
  expect(JSON.stringify(body)).not.toContain(YOURS);
  expect((await ask("child/kid/everything", null)).status).toBe(404);
});
