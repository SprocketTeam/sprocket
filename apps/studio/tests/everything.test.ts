import { beforeEach, expect, test, vi } from "vite-plus/test";
import { cloudProject, cloudValue, githubConnection } from "../db/schema.ts";
import { memoryD1 } from "./d1.ts";

const at = vi.hoisted(() => ({
  user: "me" as string | null,
  copiesFrom: null as string | null,
  files: new Map<string, string>(),
  d1: undefined as unknown,
}));

vi.mock("cloudflare:workers", () => ({ env: {}, waitUntil: () => {} }));
vi.mock("void/storage", () => ({
  storage: {
    get: async (key: string) => {
      const text = at.files.get(key);
      return text === undefined ? null : { body: text, json: async () => JSON.parse(text) };
    },
  },
}));
vi.mock("../src/account/session.ts", () => ({
  siteOrigin: () => "http://site.test",
  signedInOrBanned: async () => (at.user ? { userId: at.user, copiesFrom: at.copiesFrom } : null),
}));
vi.mock("void/db", async (actual) => {
  const real = await actual<typeof import("void/db")>();
  const db = new Proxy({}, { get: (_, key) => Reflect.get(real.createDb(at.d1 as never), key) });
  return { ...real, db };
});

const { serveEverything } = await import("../src/account/everything.ts");
const { db } = await import("void/db");
const ask = (query = "", origin = "http://site.test") =>
  serveEverything(
    new Request(`http://studio.test/api/account/everything${query}`, { headers: { origin } }),
  );

beforeEach(async () => {
  at.user = "me";
  at.copiesFrom = null;
  at.d1 = memoryD1();
  at.files = new Map([
    ["projects/me/p1.sprocket", "mine"],
    ["projects/you/p2.sprocket", "yours"],
    ["settings/me.json", JSON.stringify({ updatedAt: 1, data: { theme: "dark" } })],
  ]);
  const updatedAt = new Date();
  for (const [userId, projectId] of [
    ["me", "p1"],
    ["you", "p2"],
  ] as const) {
    await db
      .insert(cloudProject)
      .values({ userId, projectId, name: projectId, size: 1, updatedAt });
    await db
      .insert(cloudValue)
      .values({ userId, projectId, key: "$cloud:best", value: "7", updatedAt });
    await db
      .insert(githubConnection)
      .values({ userId, login: `${userId}-hub`, accessToken: "SECRET", updatedAt });
  }
});

test("gives someone what's theirs, and no tokens", async () => {
  const text = await (await ask()).text();
  expect(text).not.toContain("SECRET");
  expect(JSON.parse(text)).toMatchObject({
    projects: [{ id: "p1" }],
    shares: [],
    cloudVariables: { p1: { "$cloud:best": 7 } },
    lessons: [],
    settings: { theme: "dark" },
    github: "me-hub",
  });
  expect(text).not.toContain("p2");
  expect(await (await ask("?project=p1")).text()).toBe("mine");
  expect((await ask("?project=p2")).status).toBe(404);
});

test("only the site can read it from another page, and only signed in", async () => {
  expect((await ask()).headers.get("access-control-allow-origin")).toBe("http://site.test");
  const elsewhere = await ask("", "http://evil.test");
  expect(elsewhere.headers.get("access-control-allow-origin")).toBeNull();
  at.user = null;
  expect((await ask()).status).toBe(401);
});

test("has what someone added to an organization's teams, only when it lets them take a copy", async () => {
  const added = { size: 1, updatedAt: new Date(), ownerId: "school", userId: "team" };
  await db.insert(cloudProject).values([
    { ...added, projectId: "mine", name: "Mine", addedBy: "me", file: "cloud/mine" },
    { ...added, projectId: "theirs", name: "Theirs", addedBy: "you", file: "cloud/theirs" },
  ]);
  at.files.set("cloud/mine", "my work").set("cloud/theirs", "their work");
  const list = async () =>
    ((await (await ask()).json()) as { teamProjects: { id: string }[] }).teamProjects.map(
      (p) => p.id,
    );
  const file = async (id: string) => (await ask(`?project=${id}&team=team`)).status;
  expect([await list(), await file("mine")]).toEqual([[], 404]);
  at.copiesFrom = "other";
  expect([await list(), await file("mine")]).toEqual([[], 404]);
  at.copiesFrom = "school";
  expect([await list(), await file("mine"), await file("theirs")]).toEqual([["mine"], 200, 404]);
});
