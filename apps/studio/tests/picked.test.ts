import { beforeEach, expect, test, vi } from "vite-plus/test";
import { sharedProject, sharingBan } from "../db/schema.ts";
import { memoryD1 } from "./d1.ts";

const at = vi.hoisted(() => ({ d1: undefined as unknown }));

vi.mock("cloudflare:workers", () => ({ env: {}, waitUntil: () => {} }));
vi.mock("void/storage", () => ({ storage: {} }));
vi.mock("void/db", async (actual) => {
  const real = await actual<typeof import("void/db")>();
  const db = new Proxy({}, { get: (_, key) => Reflect.get(real.createDb(at.d1 as never), key) });
  return { ...real, db };
});

const { servePicked } = await import("../src/cloud/picked.ts");
const { db } = await import("void/db");

const HOUR = 60 * 60 * 1000;
const idOf = (letter: string) => letter.repeat(20);
const now = new Date(1_800_000_000_000);

const share = (letter: string, more: Partial<typeof sharedProject.$inferInsert> = {}) =>
  db.insert(sharedProject).values({
    id: idOf(letter),
    userId: letter,
    projectId: letter,
    name: `Game ${letter}`,
    username: `user_${letter}`,
    size: 1,
    createdAt: now,
    updatedAt: now,
    ...more,
  });

const post = (body: unknown, off = false) =>
  servePicked(
    new Request("http://studio.test/api/shared/picked", {
      method: "POST",
      body: JSON.stringify(body),
    }),
    off,
  );
const found = async (letters: string, off = false) => {
  const { projects } = (await (await post({ ids: letters.split("").map(idOf) }, off)).json()) as {
    projects: { userId: string }[];
  };
  return projects
    .map((p) => p.userId)
    .toSorted()
    .join("");
};

beforeEach(() => {
  at.d1 = memoryD1();
});

test("answers with what people can open, and nothing about the rest", async () => {
  await share("a", { audience: "public" });
  await share("b", { hiddenAt: now });
  await share("c", { removedAt: now, removedReason: "Rude" });
  await share("d", { pendingName: "Waiting" });
  const { projects } = (await (await post({ ids: "abcde".split("").map(idOf) })).json()) as {
    projects: unknown[];
  };
  expect(projects).toHaveLength(2);
  expect(projects).toContainEqual({
    id: idOf("a"),
    name: "Game a",
    userId: "a",
    username: "user_a",
    audience: "public",
    updatedAt: now.getTime(),
  });
  expect(JSON.stringify(projects)).not.toContain("Waiting");
  expect(await found("ad", true)).toBe("");
});

test("leaves out whoever is banned from sharing, until it ends", async () => {
  for (const letter of "abc") await share(letter);
  await db.insert(sharingBan).values([
    { userId: "a", until: null, createdAt: now },
    { userId: "b", until: new Date(Date.now() + HOUR), createdAt: now },
    { userId: "c", until: new Date(Date.now() - HOUR), createdAt: now },
  ]);
  expect(await found("abc")).toBe("c");
});

test("refuses what isn't a list of ids, and one too long for a query", async () => {
  for (const body of [null, {}, { ids: "a" }, { ids: Array(91).fill(idOf("a")) }])
    expect((await post(body)).status).toBe(400);
  expect((await post({ ids: Array(90).fill(idOf("a")) })).status).toBe(200);
  expect(await (await post({ ids: [1, "x", null] })).json()).toEqual({ projects: [] });
});
