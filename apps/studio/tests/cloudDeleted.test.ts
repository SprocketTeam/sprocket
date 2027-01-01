import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { createNode, type Project } from "../src/project/model.ts";
import { memoryD1 } from "./d1.ts";
import { oneScene } from "./project.ts";

const at = vi.hoisted(() => ({
  files: new Map<string, ArrayBuffer>(),
  d1: undefined as unknown,
  notes: [] as string[],
}));
const { files } = at;

vi.mock("cloudflare:workers", () => ({ env: {}, waitUntil: () => {} }));
vi.mock("void/storage", () => ({
  storage: {
    get: async (key: string) => {
      const bytes = files.get(key);
      return bytes ? { body: new Uint8Array(bytes) } : null;
    },
    put: async (key: string, bytes: ArrayBuffer) => void files.set(key, bytes),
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
  getAccount: () => ({ user: { id: "me" } }),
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
const { cloudProject } = await import("../db/schema.ts");
const { serveProject } = await import("../src/cloud/projects.ts");
const { forgetCloud, uploading, uploadProject, uploadSaved, uploadsStopped } =
  await import("../src/cloud/publish.ts");
const { cloudSave } = await import("../src/cloud/saveState.ts");
const { addProject, projectList, removeProject } = await import("../src/project/files.ts");
const { store } = await import("../src/project/store.ts");
const { setSetting } = await import("../src/settings.ts");

const ID = "22222222-2222-4222-8222-222222222222";
const project = (): Project => ({
  ...oneScene(createNode("Container", "Main")),
  id: ID,
  name: "Game",
});
const inCloud = async () => (await db.select().from(cloudProject)).map((row) => row.name);
const sent = vi.fn();

let workspace: string;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2026, 0, 1) });
  at.d1 = memoryD1();
  at.notes.length = 0;
  files.clear();
  sent.mockClear();
  vi.stubGlobal("indexedDB", { open: () => ({}) });
  vi.stubGlobal("location", { origin: "http://studio.test" });
  vi.stubGlobal("navigator", { onLine: true });
  vi.stubGlobal("fetch", async (to: string, init?: RequestInit) => {
    const request = new Request(new URL(to, "http://studio.test"), init);
    sent(request.method);
    return serveProject(request, new URL(request.url).pathname.split("/projects/")[1]!);
  });
  for (const { id } of projectList.get()) removeProject(id);
  setSetting("cloud.upload", "auto");
  workspace = addProject(project());
  store.openWorkspace(workspace, project);
  await uploadProject({ quiet: true });
  expect(await inCloud()).toEqual(["Game"]);
});
afterEach(() => {
  setSetting("cloud.upload", "manual");
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const saveAs = async (name: string) => {
  vi.setSystemTime(Date.now() + 1000);
  store.renameProject(name);
  sent.mockClear();
  uploadSaved();
  await new Promise((done) => setTimeout(done, 20));
  await vi.waitFor(() => expect(uploading.get()).toBe(false));
};

test("saving a project deleted from the cloud doesn't upload it until the person does", async () => {
  await serveProject(new Request("http://studio.test/", { method: "DELETE" }), ID);
  await saveAs("Second");
  expect(await inCloud()).toEqual([]);
  expect(at.notes).toEqual(["Second isn't in Sprocket Cloud anymore"]);
  expect(cloudSave.get().status).toBe("idle");

  await saveAs("Third");
  expect(sent).not.toHaveBeenCalled();
  expect(at.notes).toHaveLength(1);

  await uploadProject();
  expect(await inCloud()).toEqual(["Third"]);
  await saveAs("Fourth");
  expect(await inCloud()).toEqual(["Fourth"]);
});

test("a copy left from a deleted team project doesn't go to the person's own projects", async () => {
  await db.delete(cloudProject);
  forgetCloud(workspace);
  expect(uploadsStopped(workspace)).toBe(true);
  await saveAs("Second");
  expect(await inCloud()).toEqual([]);
  await uploadProject();
  expect(await inCloud()).toEqual(["Second"]);
  expect(uploadsStopped(workspace)).toBe(false);
});
