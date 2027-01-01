import type { DatabaseSync } from "node:sqlite";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import type { PickForm } from "../src/lib/explore/picks.ts";
import type { SharedNow } from "../src/lib/server/sharedProjects.ts";
import { addPerson, database } from "./database.ts";
import { addMember } from "./members.ts";

const at = vi.hoisted(() => ({
  db: undefined as unknown,
  user: null as { id: string; email: string; emailVerified: boolean } | null,
  shared: [] as unknown[] | null,
}));

vi.mock("void/env", () => ({ env: { STAFF_EMAILS: "staff@example.com" } }));
vi.mock("void/db", async (actual) => {
  const real = await actual<typeof import("void/db")>();
  return { ...real, db: new Proxy({}, { get: (_, key) => Reflect.get(at.db as object, key) }) };
});
vi.mock("#lib/server/session.ts", () => ({
  sessionOf: async () => (at.user ? { user: at.user } : null),
}));
vi.mock("#lib/server/page.ts", () => ({
  getRequest: () => new Request("http://site.test/"),
  keepPrivate: () => {},
}));
vi.mock("#lib/server/sharedProjects.ts", () => ({
  askShared: async (ids: string[]) =>
    at.shared && (at.shared as SharedNow[]).filter((p) => ids.includes(p.id)),
}));
// The handlers alone, which is what a browser's request reaches.
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const fn = { validator: () => fn, handler: (run: unknown) => run };
    return fn;
  },
}));

const { savePickedProject, removePickedProject } =
  await import("../src/lib/explore/managePicks.ts");
const { MOST_PICKS, readPicks, shareIdIn } = await import("../src/lib/server/picks.ts");
const { askShared } = await import("../src/lib/server/sharedProjects.ts");
const { db } = await import("void/db");

let sqlite: DatabaseSync;
const [A, B, C] = ["a", "b", "c"].map((letter) => letter.repeat(20)) as [string, string, string];

const project = (id: string, userId = "ana", open = true): SharedNow => ({
  id,
  name: `Game ${id[0]}`,
  userId,
  username: userId,
  audience: open ? "public" : "link",
  updatedAt: 1_700_000_000_000,
});
const form = (link: string, more: Partial<PickForm> = {}): PickForm => ({
  link,
  shelf: "game",
  summary: "Reach the flag.",
  featured: false,
  ...more,
});
const save = (data: unknown) =>
  savePickedProject({ data } as never) as Promise<{ problem?: string }>;
const remove = (id: string) => removePickedProject({ data: { id } } as never);
const rows = () => sqlite.prepare("select share_id, featured from pick order by share_id").all();
const shown = async () => (await readPicks(db, askShared)).shown?.map((p) => p.id[0]).join("");
const states = async () =>
  Object.fromEntries(
    (await readPicks(db, askShared)).managed.map((p) => [p.id[0], p.state] as const),
  );

beforeEach(async () => {
  const made = await database();
  ({ sqlite } = made);
  at.db = made.db;
  for (const id of ["ana", "ben", "student"]) addPerson(sqlite, id);
  addPerson(sqlite, "tia", "teen");
  at.user = { id: "staff", email: "staff@example.com", emailVerified: true };
  at.shared = [project(A), project(B), project(C)];
});

test("only staff can add, edit, feature, or remove", async () => {
  await save({ form: form(A) });
  const before = sqlite.prepare("select * from pick").all();
  for (const user of [
    null,
    { id: "ana", email: "ana@example.com", emailVerified: true },
    { id: "staff", email: "staff@example.com", emailVerified: false },
  ]) {
    at.user = user;
    for (const call of [
      () => save({ form: form(B) }),
      () => save({ form: form(A, { summary: "Changed.", featured: true }), editing: A }),
      () => save(null),
      () => remove(A),
    ])
      await expect(call()).rejects.toMatchObject({ isNotFound: true });
  }
  expect(sqlite.prepare("select * from pick").all()).toEqual(before);
});

test("one that people can't open anymore leaves Explore, and staff see it's gone", async () => {
  for (const id of [A, B, C]) expect(await save({ form: form(id) })).toEqual({});
  expect((await shown())?.length).toBe(3);
  // The studio leaves out hidden and removed ones, and those of someone banned (picked.test.ts there).
  at.shared = [project(A), project(C, "ana", false)];
  expect(await shown()).toBe("a");
  expect(await states()).toEqual({ a: "shown", b: "gone", c: "unlisted" });
  at.shared = null;
  expect(await readPicks(db, askShared)).toMatchObject({
    shown: null,
    managed: [{ state: "unknown" }, { state: "unknown" }, { state: "unknown" }],
  });
  await remove(B);
  expect(rows()).toHaveLength(2);
});

test("a maker who joined an organization isn't shown, and hiding a profile changes nothing", async () => {
  at.shared = [project(A, "ben"), project(B, "student"), project(C, "tia")];
  for (const id of [A, B, C]) expect(await save({ form: form(id) })).toEqual({});
  addMember(sqlite, "student");
  sqlite.exec("update user set profile = '{\"shown\":false}' where id = 'tia'");
  expect(await states()).toEqual({ a: "shown", b: "gone", c: "shown" });
  expect(JSON.stringify((await readPicks(db, askShared)).shown)).not.toContain("userId");
});

test("one pick is featured at a time", async () => {
  await save({ form: form(A, { featured: true }) });
  await save({ form: form(B, { featured: true }) });
  expect(rows()).toEqual([
    { share_id: A, featured: 0 },
    { share_id: B, featured: 1 },
  ]);
  await save({ form: form("", { featured: true }), editing: A });
  expect(rows()).toEqual([
    { share_id: A, featured: 1 },
    { share_id: B, featured: 0 },
  ]);
  await save({ form: form(""), editing: A });
  expect(rows().filter((row) => row.featured)).toEqual([]);
});

test("a pick that can't be added says why", async () => {
  const problem = async (data: unknown) => (await save(data)).problem;
  expect(await problem(null)).toBe("Pick a shelf.");
  expect(await problem({ form: form("https://example.com") })).toMatch("Paste a shared");
  expect(await problem({ form: form(A, { summary: "Mail me at sam@example.com" }) })).toMatch(
    "The summary can't have an email",
  );
  expect(await problem({ form: form("d".repeat(20)) })).toBe("That project isn't shared.");
  at.shared = [project(A, "ana", false)];
  expect(await problem({ form: form(A) })).toMatch("isn't public");
  at.shared = null;
  expect(await problem({ form: form(A) })).toBe("Couldn't reach Sprocket Studio.");
  expect(await problem({ form: form(""), editing: A })).toMatch("isn't on Explore anymore");
  at.shared = [project(A)];
  await save({ form: form(A) });
  expect(await problem({ form: form(A) })).toMatch("already on Explore");
  const add = sqlite.prepare("insert into pick values (?, 'game', '', 0, 1)");
  for (let i = 1; i < MOST_PICKS; i++) add.run(`old-${i}`);
  at.shared = [project(B)];
  expect(await problem({ form: form(B) })).toMatch("Remove one before");
});

test("reads the id from a link", () => {
  for (const text of [
    A,
    ` ${A} `,
    `https://sprocket.ethen.net/p/${A}`,
    `http://localhost:3000/p/${A}?level=2#x`,
    `https://sprocket.ethen.net/projects/id/${A}`,
    `https://studio.sprocket.ethen.net/embed?share=${A}&page`,
  ])
    expect(shareIdIn(text)).toBe(A);
  for (const text of ["", "hello", `https://sprocket.ethen.net/@${A}`, `${A}x`, `/p/${A}x`])
    expect(shareIdIn(text)).toBeUndefined();
});
