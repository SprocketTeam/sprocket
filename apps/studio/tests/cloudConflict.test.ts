import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { createNode, type Project } from "../src/project/model.ts";
import { memoryD1 } from "./d1.ts";
import { oneScene } from "./project.ts";

const at = vi.hoisted(() => ({
  files: new Map<string, ArrayBuffer>(),
  d1: undefined as unknown,
  notes: [] as string[],
  account: { user: { id: "me" } } as { user: { id: string } | null },
  /** Runs just before the next write, as another device's upload would. */
  race: undefined as (() => Promise<unknown>) | undefined,
}));
const { files } = at;

vi.mock("cloudflare:workers", () => ({ env: {}, waitUntil: () => {} }));
vi.mock("void/storage", () => ({
  storage: {
    get: async (key: string) => {
      const bytes = files.get(key);
      return bytes ? { body: new Uint8Array(bytes) } : null;
    },
    put: async (key: string, bytes: ArrayBuffer) => {
      const race = at.race;
      at.race = undefined;
      await race?.();
      files.set(key, bytes);
    },
    delete: async (keys: string | string[]) => {
      for (const key of [keys].flat()) files.delete(key);
    },
  },
}));
vi.mock("../src/account/session.ts", () => ({
  signedIn: async () => ({ userId: "me", plan: { name: "Free", limits: { storageMb: 100 } } }),
}));
vi.mock("../src/account/client.ts", async (actual) => ({
  ...(await actual<object>()),
  getAccount: () => at.account,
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

const { db, eq } = await import("void/db");
const { cloudProject } = await import("../db/schema.ts");
const { fileOf } = await import("../src/cloud/files.ts");
const { listProjects, serveProject } = await import("../src/cloud/projects.ts");
const { serveValues } = await import("../src/cloud/serve.ts");
const { publishedAt, uploading, uploadProject, uploadSaved } =
  await import("../src/cloud/publish.ts");
const { openCloudProject } = await import("../src/editor/projects/projectBrowser.ts");
const { addProject, findEntry, fromFile, loadProject, projectList, removeProject } =
  await import("../src/project/files.ts");
const { store } = await import("../src/project/store.ts");

const ID = "11111111-1111-4111-8111-111111111111";
const url = (query = "") =>
  `http://studio.test/api/x/sprocket.cloud/projects/${ID}?name=Game${query}`;
const upload = (body: string, query = "") =>
  serveProject(new Request(url(query), { method: "POST", body }), ID);
const kept = async () => {
  const [row] = await db.select().from(cloudProject).where(eq(cloudProject.projectId, ID));
  return row!;
};
const text = async () => new TextDecoder().decode(files.get(fileOf(await kept())));
const updatedAt = async (response: Response) =>
  ((await response.json()) as { updatedAt: number }).updatedAt;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2026, 0, 1) });
  at.d1 = memoryD1();
  at.race = undefined;
  files.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("uploading over another device's version", () => {
  test("replaces only the version it was made from", async () => {
    const first = await updatedAt(await upload("v1"));
    vi.setSystemTime(Date.now() + 1000);
    expect((await upload("v2", `&base=${first}`)).status).toBe(200);
    expect((await upload("other", `&base=${first}`)).status).toBe(409);
    expect((await upload("older studio")).status).toBe(409);
    expect(await text()).toBe("v2");
    // Only the version that counts is still stored.
    expect(files.size).toBe(1);
  });

  test("an upload that lands in the middle isn't replaced", async () => {
    at.race = () => upload("theirs");
    expect((await upload("mine")).status).toBe(409);
    expect(await text()).toBe("theirs");
    expect(files.size).toBe(1);

    vi.setSystemTime(Date.now() + 1000);
    const base = (await kept()).updatedAt.getTime();
    at.race = () => upload("theirs again", `&base=${base}`);
    expect((await upload("mine", `&base=${base}`)).status).toBe(409);
    expect(await text()).toBe("theirs again");
    expect(files.size).toBe(1);
  });

  test("trying again after a lost answer isn't a conflict", async () => {
    await upload("v1", "&save=a");
    expect((await upload("v1 again", "&save=a")).status).toBe(200);
    expect((await upload("other", "&save=b")).status).toBe(409);
  });

  test("a file from before each save had its own is found and replaced", async () => {
    const first = await updatedAt(await upload("v1"));
    files.clear();
    files.set(`projects/me/${ID}.sprocket`, new TextEncoder().encode("old").buffer);
    await db.update(cloudProject).set({ file: null });
    expect(await (await serveProject(new Request(url()), ID)).text()).toBe("old");
    expect((await upload("v2", "&base=1")).status).toBe(409);
    expect((await upload("v2", `&base=${first}`)).status).toBe(200);
    expect(await text()).toBe("v2");
    expect(files.size).toBe(1);
  });
});

describe("keeping both", () => {
  const project = (name: string): Project => ({
    ...oneScene(createNode("Container", "Main")),
    id: ID,
    name,
  });
  const stored = () => [...files.values()].map((f) => fromFile(new Uint8Array(f), "x").project);

  beforeEach(() => {
    vi.stubGlobal("indexedDB", { open: () => ({}) });
    for (const { id } of projectList.get()) removeProject(id);
    vi.stubGlobal("location", { origin: "http://studio.test" });
    vi.stubGlobal("navigator", { onLine: true });
    vi.stubGlobal("fetch", async (to: string, init?: RequestInit) => {
      const request = new Request(new URL(to, "http://studio.test"), init);
      const id = new URL(request.url).pathname.split("/projects/")[1];
      return id ? serveProject(request, id) : listProjects(request);
    });
  });

  const onAnotherDevice = async (name: string) => {
    const { toFile } = await import("../src/project/files.ts");
    vi.setSystemTime(Date.now() + 1000);
    files.set(fileOf(await kept()), toFile(project(name)).buffer as ArrayBuffer);
    await db
      .update(cloudProject)
      .set({ updatedAt: new Date() })
      .where(eq(cloudProject.projectId, ID));
    return { id: ID, name, size: 1, updatedAt: Date.now() };
  };

  test("an upload over a newer version goes up as another project", async () => {
    const workspace = addProject(project("Game"));
    store.openWorkspace(workspace, () => project("Game"));
    await uploadProject({ quiet: true });
    expect(stored().map((p) => p.name)).toEqual(["Game"]);
    expect(publishedAt(workspace)).toBe(Date.now());

    await onAnotherDevice("Theirs");
    vi.setSystemTime(Date.now() + 1000);
    store.renameProject("Mine");
    await uploadProject({ quiet: true });
    expect(stored().map((p) => p.name)).toEqual(["Theirs", "Mine copy"]);
    expect(store.state.project.name).toBe("Mine copy");
    expect(store.state.project.id).not.toBe(ID);
    expect(at.notes.at(-1)).toBe("Mine also changed on another device");

    // The two are apart from now on.
    await uploadProject({ quiet: true });
    expect(files.size).toBe(2);
  });

  test("saving uploads a project that's in the cloud, and only the first upload has a message", async () => {
    const workspace = addProject(project("Game"));
    store.openWorkspace(workspace, () => project("Game"));
    const names = () => stored().map((p) => p.name);
    const rename = (name: string) => {
      vi.setSystemTime(Date.now() + 1000);
      store.renameProject(name);
    };
    at.notes.length = 0;
    uploadSaved();
    await new Promise((done) => setTimeout(done, 20));
    expect(files.size).toBe(0);

    await uploadProject();
    expect(at.notes).toEqual(["Uploaded Game to Sprocket Cloud"]);
    rename("Second");
    uploadSaved();
    await vi.waitFor(() => expect(names()).toEqual(["Second"]));
    rename("Third");
    // Right after the last one, without the minute that auto save waits.
    await vi.waitFor(() => expect(uploading.get()).toBe(false));
    uploadSaved();
    await vi.waitFor(() => expect(names()).toEqual(["Third"]), { timeout: 4000 });
    rename("Fourth");
    await uploadProject();
    expect(at.notes).toHaveLength(1);

    at.account = { user: null };
    rename("Fifth");
    uploadSaved();
    await new Promise((done) => setTimeout(done, 20));
    expect(names()).toEqual(["Fourth"]);
    at.account = { user: { id: "me" } };
  });

  test("opening a newer version keeps edits made here, and replaces a copy with none", async () => {
    const workspace = addProject(project("Game"));
    store.openWorkspace(workspace, () => project("Game"));
    await uploadProject({ quiet: true });
    await openCloudProject(await onAnotherDevice("Second")).catch(() => {});
    expect(projectList.get().map((e) => e.name)).toEqual(["Second"]);

    vi.setSystemTime(Date.now() + 1000);
    store.renameProject("Mine");
    await openCloudProject(await onAnotherDevice("Third")).catch(() => {});
    expect(
      projectList
        .get()
        .map((e) => e.name)
        .toSorted(),
    ).toEqual(["Mine copy", "Third"]);
    expect(findEntry(workspace)?.name).toBe("Mine copy");
    expect(loadProject(workspace)?.id).not.toBe(ID);
    expect(stored().map((p) => p.name)).toEqual(["Third"]);
  });
});

test("a project deleted for good takes its owner's cloud variables, and nobody else's", async () => {
  const values = (user: string, project: string, body?: object) =>
    serveValues(
      new Request("http://studio.test/", {
        ...(body && { method: "POST", body: JSON.stringify(body) }),
      }),
      project,
      user,
      user,
    ).then((response) => response.json());
  const other = ID.replaceAll("1", "2");
  const set = { "$cloud:App.score": "5" };
  for (const [user, project] of [
    ["me", ID],
    ["me", other],
    ["friend", ID],
  ] as const)
    await values(user, project, { values: set });
  await upload("v1");
  await serveProject(new Request(url(), { method: "DELETE" }), ID);
  // It's in the trash, and could come back.
  expect(await values("me", ID)).toEqual({ values: set });
  const { cloudTrash } = await import("../db/schema.ts");
  const { purge } = await import("../src/cloud/trash.ts");
  const { storage } = await import("void/storage");
  await purge(
    db,
    storage,
    (await db.select().from(cloudTrash)).map(({ id }) => id),
  );
  expect(files.size).toBe(0);
  expect(await values("me", ID)).toEqual({ values: {} });
  expect(await values("me", other)).toEqual({ values: set });
  expect(await values("friend", ID)).toEqual({ values: set });
});
