import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { memoryD1 } from "./d1.ts";
import { oneScene } from "./project.ts";

const at = vi.hoisted(() => ({ d1: undefined as unknown, user: null as string | null }));

vi.mock("cloudflare:workers", () => ({ env: {}, waitUntil: () => {} }));
vi.mock("void/storage", () => ({
  storage: { get: async () => null, delete: async () => {}, list: async () => ({ objects: [] }) },
}));
vi.mock("../src/account/session.ts", () => ({
  SiteUnreachable: class extends Error {},
  siteOrigin: () => "http://site.test",
  signedIn: async () => at.user && { userId: at.user, features: [] },
  signedInOrBanned: async () => at.user && { userId: at.user },
}));
vi.mock("void/db", async (actual) => {
  const real = await actual<typeof import("void/db")>();
  const db = new Proxy({}, { get: (_, key) => Reflect.get(real.createDb(at.d1 as never), key) });
  return { ...real, db };
});

const { db, eq } = await import("void/db");
const tables = await import("../db/schema.ts");
const { savedProject, saveProject } = await import("../src/course/projects.ts");
const { asLearner, lessonFor, MAX_SAVE_BODY, readBody } = await import("../src/course/serve.ts");
const { LESSON_BYTES } = await import("../src/course/api.ts");
const { serveExtension } = await import("../src/extensions/serve.ts");
const { serveEverything } = await import("../src/account/everything.ts");
const { serveChildData } = await import("../src/account/childData.ts");
const { forgetAccount } = await import("../src/account/forget.ts");
const { cloudUsage, keptInCloud } = await import("../src/account/plan.ts");
const { fromFile, toFile } = await import("../src/project/files.ts");

const PROJECT = oneScene({ id: "root", type: "Container", name: "App", props: {}, children: [] });
const named = (name: string) => Buffer.from(toFile({ ...PROJECT, name })).toString("base64");
const nameOf = (file: Uint8Array) => fromFile(file, "x").project.name;

const learner = (id: string) => ({ id, features: [] });
/** What a device sends. */
async function save(user: string, body: object, lesson = "one") {
  at.user = user;
  const request = new Request(`http://studio.test/api/academy/projects/${lesson}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ version: "v1", base: null, save: crypto.randomUUID(), ...body }),
  });
  const response = await asLearner(request, "project", async (who) =>
    saveProject(who, lesson, await readBody(request, MAX_SAVE_BODY)),
  );
  const { updatedAt, error } = (await response.json()) as { updatedAt: number; error?: string };
  return { status: response.status, updatedAt, error };
}
const saved = async (user: string, lesson = "one") => {
  const found = (await savedProject(learner(user), lesson, null))?.saved;
  if (!found || found === "same") return found ?? null;
  return nameOf(Buffer.from(found.file, "base64"));
};
const publish = async (id: string, version: string, starter: string, course = "start") => {
  const updatedAt = new Date();
  await db
    .insert(tables.lessonVersion)
    .values({
      lessonId: id,
      version,
      content: JSON.stringify({ starter }),
      key: "{}",
      createdAt: updatedAt,
    })
    .onConflictDoNothing();
  await db
    .insert(tables.lesson)
    .values({ id, course, position: 1, title: `Lesson ${id}`, version, updatedAt })
    .onConflictDoUpdate({ target: tables.lesson.id, set: { version } });
};

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2026, 11, 26) });
  at.d1 = memoryD1();
  await publish("one", "v1", "a");
  await publish("two", "v1", "a");
});
afterEach(() => void vi.useRealTimers());

test("a lesson's project is kept for its learner and nobody else", async () => {
  expect(await saved("ana")).toBeNull();
  expect((await save("ana", { file: named("Ana's") })).status).toBe(200);
  expect(await saved("ana")).toBe("Ana's");
  expect(await saved("ben")).toBeNull();
  expect((await save("ben", { file: named("Ben's") })).status).toBe(200);
  expect(await saved("ana")).toBe("Ana's");
  at.user = null;
  const request = new Request("http://studio.test/api/academy/projects/one");
  expect((await asLearner(request, null, async () => new Response())).status).toBe(401);
});

test("a save only replaces the version it was made from", async () => {
  const first = await save("ana", { file: named("First") });
  const second = await save("ana", { file: named("Second"), base: first.updatedAt });
  // In the same millisecond, and still another version.
  expect(second.updatedAt).toBeGreaterThan(first.updatedAt);
  const late = await save("ana", { file: named("Late"), base: first.updatedAt });
  expect(late).toMatchObject({ status: 409, updatedAt: second.updatedAt });
  expect((await save("ana", { file: named("Another device's first") })).status).toBe(409);
  expect(await saved("ana")).toBe("Second");
});

test("trying again after a lost answer isn't another device", async () => {
  const lost = { file: named("Mine"), save: "s1" };
  await save("ana", lost);
  expect((await save("ana", { ...lost, file: named("Mine, later") })).status).toBe(200);
  expect(await saved("ana")).toBe("Mine, later");
});

test("a device that has the version gets no file, and hears when it isn't the newest", async () => {
  const { updatedAt } = await save("ana", { file: named("Mine") });
  expect((await savedProject(learner("ana"), "one", updatedAt))?.saved).toBe("same");
  expect((await savedProject(learner("ana"), "one", updatedAt - 1))?.saved).toMatchObject({
    updatedAt,
  });
});

test("only a project file of up to 1 MB is taken, whatever someone's storage has", async () => {
  await db.insert(tables.cloudProject).values({
    userId: "ana",
    projectId: "p",
    name: "Big",
    size: 10 ** 12,
    updatedAt: new Date(),
  });
  expect((await save("ana", { file: named("Fits") })).status).toBe(200);
  const zip = (bytes: number) =>
    Buffer.concat([Buffer.from("PK\u0003\u0004"), Buffer.alloc(bytes - 4)]).toString("base64");
  expect((await save("ben", { file: zip(LESSON_BYTES) })).status).toBe(200);
  const over = await save("cam", { file: zip(LESSON_BYTES + 1) });
  expect(over.status).toBe(413);
  expect(over.error).toMatch(/too big to save/);
  for (const file of ["", "hello", Buffer.from("not a zip").toString("base64"), 5])
    expect((await save("cam", { file })).status).toBe(400);
  expect((await save("cam", { file: named("x"), base: "1" })).status).toBe(400);
  expect((await save("cam", { file: named("x") }, "nope")).status).toBe(404);
});

test("a new version of a lesson says so only when its starter changed", async () => {
  await save("ana", { file: named("Mine") });
  await publish("one", "v2", "a");
  const words = await savedProject(learner("ana"), "one", null);
  expect(words).toMatchObject({ version: "v2", saved: { updatedAt: expect.any(Number) } });
  expect(words?.changed).toBeUndefined();
  await publish("one", "v3", "b");
  expect((await savedProject(learner("ana"), "one", null))?.changed).toBe(true);
  expect(await saved("ana")).toBe("Mine");
});

test("it says when the lesson was first opened, for copies from before", async () => {
  expect((await savedProject(learner("ana"), "one", null))?.startedAt).toBeNull();
  await lessonFor(learner("ana"), "one");
  expect((await savedProject(learner("ana"), "one", null))?.startedAt).toBe(Date.now());
});

const site = (path: string, method: string, user: string | null) => {
  at.user = user;
  return serveExtension(
    new Request(`http://studio.test/api/x/sprocket.cloud/${path}`, { method }),
    "sprocket.cloud",
    path,
  );
};

test("starting over on the site is heard on a device that still has the old version", async () => {
  const { updatedAt } = await save("ana", { file: named("Mine") });
  await save("ben", { file: named("Ben's") });
  expect((await site("lessons/one", "DELETE", null)).status).toBe(401);
  expect((await site("lessons/one", "GET", "ana")).status).toBe(404);
  expect((await site("lessons/one", "DELETE", "ana")).status).toBe(200);
  expect(await saved("ana")).toBeNull();
  expect(await saved("ben")).toBe("Ben's");
  const old = await save("ana", { file: named("Old"), base: updatedAt });
  expect(old).toMatchObject({ status: 409, updatedAt: null });
});

test("lessons count as storage, and not as projects", async () => {
  await save("ana", { file: named("Mine") });
  await save("ana", { file: named("Two") }, "two");
  await db.update(tables.lesson).set({ published: false }).where(eq(tables.lesson.id, "two"));
  const usage = await cloudUsage("ana");
  const { lessons, projects } = await keptInCloud("ana");
  expect(projects).toEqual([]);
  expect(usage.projects).toBe(0);
  expect(lessons).toMatchObject([
    { id: "one", name: "Lesson one", open: true },
    { id: "two", name: "Lesson two", open: false },
  ]);
  expect(usage.bytes).toBe(lessons!.reduce((sum, { bytes }) => sum + bytes, 0));
});

test("a copy of everything has them, for the learner and for a parent", async () => {
  await save("ana", { file: named("Mine") });
  at.user = "ana";
  const everything = (query = "") =>
    serveEverything(new Request(`http://studio.test/api/account/everything${query}`));
  expect(await (await everything()).json()).toMatchObject({
    lessonProjects: [{ id: "one", name: "Lesson one" }],
  });
  expect(nameOf(new Uint8Array(await (await everything("?lesson=one")).arrayBuffer()))).toBe(
    "Mine",
  );
  at.user = "ben";
  expect((await everything("?lesson=one")).status).toBe(404);

  const child = (path?: string) =>
    serveChildData(new Request("http://studio.test/api/shared/child/ana"), "ana", path);
  const { projects } = (await (await child("everything")).json()) as { projects: { id: string }[] };
  expect(projects).toMatchObject([{ id: "lesson.one", name: "Lesson one (lesson)" }]);
  const file = await child(projects[0]!.id);
  expect(nameOf(new Uint8Array(await file.arrayBuffer()))).toBe("Mine");
  expect((await child("lesson.two")).status).toBe(404);
});

test("deleting an account deletes them", async () => {
  await save("ana", { file: named("Mine") });
  await save("ben", { file: named("Ben's") });
  await forgetAccount("ana");
  expect(await saved("ana")).toBeNull();
  expect(await saved("ben")).toBe("Ben's");
});
