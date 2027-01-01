import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { memoryD1 } from "./d1.ts";
import { oneScene } from "./project.ts";

const at = vi.hoisted(() => ({
  d1: undefined as unknown,
  user: "ana" as string | null,
  online: true,
  notes: [] as string[],
  picked: undefined as "this" | "other" | undefined,
  asked: 0,
  posts: 0,
  /** The server saves, and its answer doesn't arrive. */
  loseAnswer: false,
}));

vi.mock("cloudflare:workers", () => ({ env: {}, waitUntil: () => {} }));
vi.mock("void/storage", () => ({ storage: {} }));
vi.mock("../src/account/session.ts", () => ({
  SiteUnreachable: class extends Error {},
  signedIn: async () => at.user && { userId: at.user, features: [] },
}));
vi.mock("../src/account/client.ts", async (actual) => ({
  ...(await actual<object>()),
  getAccount: () => ({ user: at.user && { id: at.user } }),
  refreshAccount: async () => {},
}));
vi.mock("../src/editor/shell/notifications.ts", async (actual) => ({
  ...(await actual<object>()),
  notify: ({ title }: { title: string }) => void at.notes.push(title),
}));
vi.mock("void/db", async (actual) => {
  const real = await actual<typeof import("void/db")>();
  const db = new Proxy({}, { get: (_, key) => Reflect.get(real.createDb(at.d1 as never), key) });
  return { ...real, db };
});

const { db } = await import("void/db");
const tables = await import("../db/schema.ts");
const { savedProject, saveProject } = await import("../src/course/projects.ts");
const { asLearner, readBody, reply, MAX_SAVE_BODY } = await import("../src/course/serve.ts");
const { lessonSave, prepareLesson, saveLesson, watchLessons } =
  await import("../src/course/lessonSave.ts");
const { fromFile, toFile, projectKey } = await import("../src/project/files.ts");
const { store } = await import("../src/project/store.ts");

const PROJECT = oneScene({ id: "root", type: "Container", name: "App", props: {}, children: [] });
const named = (name: string) => ({ ...PROJECT, name });

async function serve(input: string, init?: RequestInit) {
  if (!at.online) throw new TypeError("Failed to fetch");
  const url = new URL(input, "http://studio.test");
  const lesson = url.pathname.split("/").pop()!;
  const request = new Request(url, init);
  if (init?.method === "POST") {
    at.posts++;
    const response = await asLearner(request, null, async (who) =>
      saveProject(who, lesson, await readBody(request, MAX_SAVE_BODY)),
    );
    if (at.loseAnswer) throw new TypeError("Failed to fetch");
    return response;
  }
  return asLearner(request, null, async (who) =>
    reply(await savedProject(who, lesson, Number(url.searchParams.get("have")) || null)),
  );
}

/** What the account has. */
async function inAccount(user = "ana", lesson = "one") {
  const found = await savedProject({ id: user, features: [] }, lesson, null);
  if (!found?.saved || found.saved === "same") return null;
  return {
    name: fromFile(Buffer.from(found.saved.file, "base64"), "x").project.name,
    updatedAt: found.saved.updatedAt,
  };
}

/** A save from another device. */
const elsewhere = async (name: string, base: number | null) =>
  (
    await saveProject({ id: "ana", features: [] }, "one", {
      file: Buffer.from(toFile(named(name))).toString("base64"),
      version: "v1",
      base,
      save: crypto.randomUUID(),
    })
  ).status;

async function open(lesson = "one") {
  const prepared = await prepareLesson(lesson);
  if ("status" in prepared) throw new Error(`${prepared.status} ${prepared.error}`);
  store.openWorkspace(prepared.workspace, () => named("Starter"), null, prepared.project);
  prepared.opened();
  await settled();
  return prepared;
}
const leave = async () => {
  store.openWorkspace("mine", () => named("Mine"));
  await settled();
};
const settled = () => new Promise((resolve) => setTimeout(resolve, 60));
const edit = (name: string) => store.renameProject(name);
const kept = () =>
  Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).filter((k) =>
    /^sprocket:(unsent-lesson|project:ext):/.test(k),
  );

let stop: () => void;
beforeEach(async () => {
  localStorage.clear();
  Object.assign(at, {
    user: "ana",
    online: true,
    notes: [],
    picked: undefined,
    asked: 0,
    posts: 0,
    loseAnswer: false,
  });
  at.d1 = memoryD1();
  vi.stubGlobal("fetch", vi.fn(serve));
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("location", { origin: "http://studio.test" });
  vi.stubGlobal("document", Object.assign(new EventTarget(), { visibilityState: "visible" }));
  const updatedAt = new Date();
  for (const id of ["one", "two"]) {
    await db.insert(tables.lessonVersion).values({
      lessonId: id,
      version: "v1",
      content: "{}",
      key: "{}",
      createdAt: updatedAt,
    });
    await db
      .insert(tables.lesson)
      .values({ id, course: "start", position: 1, title: id, version: "v1", updatedAt });
  }
  stop = watchLessons(async () => {
    at.asked++;
    return at.picked;
  });
});
afterEach(async () => {
  at.online = true;
  await leave();
  stop();
  vi.unstubAllGlobals();
});

test("a lesson saves to the account, and this device keeps nothing after", async () => {
  await open();
  expect(store.state.project.name).toBe("Starter");
  await saveLesson();
  // Opening it isn't a change.
  expect(at.posts).toBe(0);
  edit("Ana's");
  expect(lessonSave.get()?.status).toBe("saving");
  await saveLesson();
  expect((await inAccount())?.name).toBe("Ana's");
  expect(lessonSave.get()?.status).toBe("saved");
  store.flushSave();
  expect(kept()).toEqual([]);
  await leave();
  await open();
  expect(store.state.project.name).toBe("Ana's");
});

test("leaving a lesson sends its last change", async () => {
  await open();
  edit("Just before");
  await leave();
  expect((await inAccount())?.name).toBe("Just before");
  expect(kept()).toEqual([]);
});

test("offline, changes wait here, a message says so once, and the next person never gets them", async () => {
  await open();
  at.online = false;
  edit("Offline");
  await saveLesson();
  edit("Offline, later");
  await saveLesson();
  expect(at.notes).toEqual(["Couldn't reach Sprocket"]);
  expect(lessonSave.get()?.status).toBe("offline");
  await leave();
  expect(kept()).not.toEqual([]);
  // The site is back, with someone else signed in.
  at.user = "ben";
  at.online = true;
  window.dispatchEvent(new Event("online"));
  await settled();
  await open();
  expect(store.state.project.name).toBe("Starter");
  expect(await inAccount("ben")).toBeNull();
  await leave();
  at.user = "ana";
  await open();
  expect(store.state.project.name).toBe("Offline, later");
  expect((await inAccount())?.name).toBe("Offline, later");
  expect(kept()).toEqual([]);
});

test("back online, the open lesson saves and says so", async () => {
  await open();
  at.online = false;
  window.dispatchEvent(new Event("offline"));
  edit("While away");
  at.online = true;
  window.dispatchEvent(new Event("online"));
  await settled();
  expect((await inAccount())?.name).toBe("While away");
  expect(at.notes.at(-1)).toBe("You're back online");
});

test("a save whose answer was lost isn't taken for another device's", async () => {
  await open();
  edit("Lost answer");
  at.loseAnswer = true;
  await saveLesson();
  at.loseAnswer = false;
  edit("And more");
  await saveLesson();
  expect((await inAccount())?.name).toBe("And more");
  expect(at.asked).toBe(0);
});

test("another device's version is never replaced without asking, and the one not picked can come back", async () => {
  await open();
  edit("First");
  await saveLesson();
  expect(await elsewhere("Phone", (await inAccount())!.updatedAt)).toBe(200);
  edit("Laptop");
  await saveLesson();
  await settled();
  expect(at.asked).toBe(1);
  expect(lessonSave.get()?.status).toBe("conflict");
  expect((await inAccount())?.name).toBe("Phone");

  at.picked = "other";
  await saveLesson();
  expect(store.state.project.name).toBe("Phone");
  for (const step of store.history.takeUndo())
    if (step.kind === "project") store.applyHistory(step, "undo");
  expect(store.state.project.name).toBe("Laptop");
  await saveLesson();
  expect((await inAccount())?.name).toBe("Laptop");

  expect(await elsewhere("Phone again", (await inAccount())!.updatedAt)).toBe(200);
  at.picked = "this";
  edit("Laptop again");
  await saveLesson();
  await settled();
  expect((await inAccount())?.name).toBe("Laptop again");
  expect(store.state.timeline.map((e) => e.project.name)).toContain("Phone again");
});

test("with nothing to send, the newest version opens by itself", async () => {
  await open();
  edit("First");
  await saveLesson();
  await elsewhere("Phone", (await inAccount())!.updatedAt);
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + 60_000);
  document.dispatchEvent(new Event("visibilitychange"));
  await settled();
  vi.restoreAllMocks();
  expect(store.state.project.name).toBe("Phone");
  expect(kept()).toEqual([]);
});

test("a project that's only in this browser moves to the account", async () => {
  const old = projectKey("ext:sprocket.academy:one");
  localStorage.setItem(old, JSON.stringify(named("Before accounts")));
  await open();
  await saveLesson();
  expect(store.state.project.name).toBe("Before accounts");
  expect((await inAccount())?.name).toBe("Before accounts");
  expect(localStorage.getItem(old)).toBeNull();
});

test("a lesson doesn't open when the account can't be read", async () => {
  at.online = false;
  expect(await prepareLesson("one")).toEqual({ status: 0 });
});

test("another account that signed in since doesn't get the open lesson", async () => {
  await open();
  edit("Ana's");
  at.user = "ben";
  await saveLesson();
  expect(await inAccount("ben")).toBeNull();
  expect(lessonSave.get()).toMatchObject({ status: "failed", signedOut: true });
  at.user = "ana";
  await saveLesson();
  expect((await inAccount())?.name).toBe("Ana's");
});
