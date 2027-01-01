import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { createNode, type Project } from "../src/project/model.ts";
import { memoryD1 } from "./d1.ts";
import { oneScene } from "./project.ts";

const T = "aaaaaaaa-1111-4111-8111-111111111111";
const ID = "11111111-1111-4111-8111-111111111111";

const at = vi.hoisted(() => ({
  files: new Map<string, ArrayBuffer>(),
  d1: undefined as unknown,
  inTeam: true,
  most: 5,
  notes: [] as { title: string; actions?: { label: string; run: () => void }[] }[],
  errors: [] as string[],
}));

vi.mock("cloudflare:workers", () => ({ env: {}, waitUntil: () => {} }));
vi.mock("void/storage", () => ({
  storage: {
    get: async (key: string) => {
      const bytes = at.files.get(key);
      return bytes ? { body: new Uint8Array(bytes) } : null;
    },
    put: async (key: string, bytes: ArrayBuffer) => void at.files.set(key, bytes),
    delete: async (keys: string | string[]) => {
      for (const key of [keys].flat()) at.files.delete(key);
    },
  },
}));
vi.mock("../src/account/session.ts", () => ({
  signedIn: async () => ({ userId: "me", plan: { name: "Free", limits: { storageMb: 100 } } }),
}));
vi.mock("../src/cloud/askSite.ts", () => ({
  askSite: async (_: string, { teamId }: { teamId?: string }) => {
    const team = { id: T, name: "Team", ownerId: "ana", owner: "ana", storageMb: 100 };
    const mine = at.inTeam ? { ...team, projects: at.most } : null;
    return Response.json(teamId ? { team: mine } : { teams: mine ? [mine] : [] });
  },
}));
vi.mock("../src/account/client.ts", async (actual) => ({
  ...(await actual<object>()),
  getAccount: () => ({ user: { id: "me" } }),
}));
vi.mock("../src/editor/shell/notifications.ts", async (actual) => ({
  ...(await actual<object>()),
  notify: (note: (typeof at.notes)[number]) => void at.notes.push(note),
  showError: ({ detail }: { detail: string }) => void at.errors.push(detail),
}));
vi.mock("void/db", async (actual) => {
  const real = await actual<typeof import("void/db")>();
  const db = new Proxy({}, { get: (_, key) => Reflect.get(real.createDb(at.d1 as never), key) });
  return { ...real, db };
});

const { db, eq } = await import("void/db");
const { cloudProject } = await import("../db/schema.ts");
const { fileOf } = await import("../src/cloud/files.ts");
const { serveExtension } = await import("../src/extensions/serve.ts");
const { publishedAt, uploading, uploadProject, uploadSaved } =
  await import("../src/cloud/publish.ts");
const { cloudSave, teamProblemOf, teamSaveRequest } = await import("../src/cloud/saveState.ts");
const { setTeamLink, teamLinkOf } = await import("../src/cloud/teamLink.ts");
const { addProject, fromFile, projectList, removeProject, toFile } =
  await import("../src/project/files.ts");
const { store } = await import("../src/project/store.ts");
const { deleteCloudProject, loadTeams, moveCloudProject, openCloudProject } =
  await import("../src/editor/projects/projectBrowser.ts");
const { checkTeamVersion, loadNewer, saveAgain, saveAsCopy, saveOpenTo } =
  await import("../src/cloud/teamSave.ts");

const project = (name: string): Project => ({
  ...oneScene(createNode("Container", "Main")),
  id: ID,
  name,
});
const inCloud = async () => {
  const rows = await db.select().from(cloudProject);
  return rows
    .map((row) => ({
      space: row.userId,
      id: row.projectId,
      name: fromFile(new Uint8Array(at.files.get(fileOf(row))!), "x").project.name,
    }))
    .toSorted((a, b) => a.name.localeCompare(b.name));
};
const names = async () =>
  (await inCloud()).map((p) => `${p.space === T ? "team" : "me"}:${p.name}`);

/** Someone else in the team saves the project. */
async function theirs(name: string) {
  vi.setSystemTime(Date.now() + 1000);
  const [row] = await db.select().from(cloudProject).where(eq(cloudProject.projectId, ID));
  at.files.set(fileOf(row!), toFile(project(name)).buffer as ArrayBuffer);
  await db.update(cloudProject).set({ updatedAt: new Date(), name });
}
const rename = (name: string) => {
  vi.setSystemTime(Date.now() + 1000);
  store.renameProject(name);
};

let workspace: string;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2027, 0, 1) });
  at.d1 = memoryD1();
  at.files.clear();
  at.inTeam = true;
  at.most = 5;
  vi.stubGlobal("indexedDB", { open: () => ({}) });
  vi.stubGlobal("location", { origin: "http://studio.test" });
  vi.stubGlobal("navigator", { onLine: true });
  vi.stubGlobal("fetch", async (to: string, init?: RequestInit) => {
    const request = new Request(new URL(to, "http://studio.test"), init);
    const { pathname } = new URL(request.url);
    return serveExtension(request, "sprocket.cloud", pathname.split("/sprocket.cloud/")[1]!);
  });
  for (const { id } of projectList.get()) removeProject(id);
  cloudSave.set({ status: "idle" });
  teamSaveRequest.set(null);
  workspace = addProject(project("Game"));
  store.openWorkspace(workspace, () => project("Game"));
  setTeamLink(workspace, { id: T, name: "Team" });
  await uploadProject();
  at.notes.length = 0;
  at.errors.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("a new project goes to the team, and saves go there too", async () => {
  expect(await names()).toEqual(["team:Game"]);
  rename("Better");
  uploadSaved();
  await vi.waitFor(async () => expect(await names()).toEqual(["team:Better"]));
});

test("someone else's save is never replaced, and saving again doesn't try", async () => {
  await theirs("Theirs");
  rename("Mine");
  uploadSaved();
  await vi.waitFor(() => expect(teamProblemOf(cloudSave.get(), workspace)).toBe("changed"));
  await vi.waitFor(() => expect(uploading.get()).toBe(false));
  expect(await names()).toEqual(["team:Theirs"]);
  expect(store.state.project.name).toBe("Mine");
  expect(at.notes.map((note) => note.title)).toEqual(["Mine isn't saved to Team"]);
  at.notes[0]!.actions![0]!.run();
  expect(teamSaveRequest.get()).toBe(workspace);
  rename("Mine too");
  uploadSaved();
  await new Promise((done) => setTimeout(done, 20));
  expect(at.notes).toHaveLength(1);
  // The button asks right away, and still replaces nothing.
  teamSaveRequest.set(null);
  await uploadProject();
  expect(teamSaveRequest.get()).toBe(workspace);
  expect(await names()).toEqual(["team:Theirs"]);
});

test("a copy keeps both versions in the team", async () => {
  await theirs("Theirs");
  rename("Mine");
  await uploadProject();
  await saveAsCopy();
  expect(await names()).toEqual(["team:Mine copy", "team:Theirs"]);
  expect(cloudSave.get().status).toBe("saved");
  rename("Mine again");
  await uploadProject();
  expect(await names()).toEqual(["team:Mine again", "team:Theirs"]);
});

test("a copy that doesn't fit stays on this device", async () => {
  at.most = 1;
  await theirs("Theirs");
  rename("Mine");
  await uploadProject();
  await saveAsCopy();
  expect(at.errors[0]).toContain("A team can have 1 projects");
  expect(await names()).toEqual(["team:Theirs"]);
  expect(store.state.project.name).toBe("Mine copy");
});

test("the newer version replaces the one here, which stays in the Timeline", async () => {
  await theirs("Theirs");
  rename("Mine");
  await uploadProject();
  await loadNewer();
  expect(store.state.project.name).toBe("Theirs");
  expect(store.state.timeline.map((entry) => entry.project.name)).toContain("Mine");
  expect(cloudSave.get().status).toBe("idle");
  rename("Together");
  await uploadProject();
  expect(await names()).toEqual(["team:Together"]);
});

test("opening one says when someone else saved it", async () => {
  await checkTeamVersion();
  expect(at.notes).toEqual([]);
  await theirs("Theirs");
  await checkTeamVersion();
  await checkTeamVersion();
  expect(at.notes.map((n) => [n.title, n.actions!.map((a) => a.label)])).toEqual([
    ["Someone else saved Game", ["Load Newer Version"]],
  ]);
  await theirs("Theirs 2");
  rename("Mine");
  await checkTeamVersion();
  expect(at.notes.at(-1)!.actions!.map((a) => a.label)).toEqual([
    "Save a Copy",
    "Load Newer Version",
  ]);
});

test("opening a newer version from the list keeps changes made here apart", async () => {
  await theirs("Theirs");
  rename("Mine");
  const [team] = await loadTeams();
  await openCloudProject(team!.projects[0]!).catch(() => {});
  const local = projectList.get().map((entry) => entry.name);
  expect(local.toSorted((a, b) => a.localeCompare(b))).toEqual(["Mine copy", "Theirs"]);
  // The one that stepped aside doesn't go to the team by itself.
  expect(teamLinkOf(workspace)).toBeNull();
  expect(await names()).toEqual(["team:Theirs"]);
});

test("a project that someone deleted isn't brought back until this person says so", async () => {
  await db.delete(cloudProject);
  rename("Mine");
  await uploadProject();
  expect(teamProblemOf(cloudSave.get(), workspace)).toBe("gone");
  expect(await names()).toEqual([]);
  await saveAgain("gone");
  expect(await names()).toEqual(["team:Mine"]);
});

test("someone who isn't in the team anymore can keep their version", async () => {
  at.inTeam = false;
  rename("Mine");
  await uploadProject();
  expect(teamProblemOf(cloudSave.get(), workspace)).toBe("left");
  await saveAgain("left");
  expect(await names()).toEqual(["team:Game", "me:Mine"]);
  expect(teamLinkOf(workspace)).toBeNull();
});

test("moving from the editor or a list, and the next save follows", async () => {
  await saveOpenTo(null);
  expect(await names()).toEqual(["me:Game"]);
  await saveOpenTo({ id: T, name: "Team" });
  expect(await names()).toEqual(["team:Game"]);
  const [team] = await loadTeams();
  await moveCloudProject(team!.projects[0]!, null);
  expect(teamLinkOf(workspace)).toBeNull();
  // Moved on another device: this one still has it at the old place.
  setTeamLink(workspace, { id: T, name: "Team" });
  rename("Later");
  await uploadProject();
  expect(await names()).toEqual(["me:Later"]);
  expect(teamLinkOf(workspace)).toBeNull();
});

test("putting it in the trash leaves the copy here, on its own", async () => {
  const [team] = await loadTeams();
  await deleteCloudProject(team!.projects[0]!);
  expect(await names()).toEqual([]);
  expect(projectList.get()).toHaveLength(1);
  expect(teamLinkOf(workspace)).toBeNull();
  expect(publishedAt(workspace)).toBeUndefined();
});
