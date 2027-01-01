import type { DatabaseSync } from "node:sqlite";
import { beforeEach, expect, test } from "vite-plus/test";
import {
  like,
  likeCounts,
  likedProjects,
  LIKES_A_DAY,
  likeState,
  unlike,
} from "../src/lib/server/likes.ts";
import type { Database } from "../src/lib/server/notify.ts";
import type { SharedNow } from "../src/lib/server/sharedProjects.ts";
import { addPerson, database } from "./database.ts";
import { addMember } from "./members.ts";

const GAME = "g".repeat(20);
const OTHER = "h".repeat(20);

let db: Database;
let sqlite: DatabaseSync;
/** What the studio still shares. Null is a studio that doesn't answer. */
let shared: SharedNow[] | null;
let asked = 0;

const project = (id: string, userId: string): SharedNow => ({
  id,
  name: `Game ${id[0]}`,
  userId,
  username: userId,
  audience: "public",
  updatedAt: 1_700_000_000_000,
});
const ask = async (ids: string[]) => {
  asked++;
  return shared && shared.filter((p) => ids.includes(p.id));
};
// The same rule as `standingOf`, which needs the real server.
const standing = async (userId: string) => ({
  meets: !["kid", "student"].includes(userId),
});
const world = (now?: number) => ({ db, ask, standing, now });
const rows = (sql: string) => sqlite.prepare(sql).all();

beforeEach(async () => {
  ({ db, sqlite } = await database());
  for (const id of ["ana", "ben", "student"]) addPerson(sqlite, id);
  addPerson(sqlite, "tia", "teen");
  addPerson(sqlite, "kid", "child");
  addMember(sqlite, "student");
  shared = [project(GAME, "ana"), project(OTHER, "ana")];
  asked = 0;
});

test("a like counts once, and its owner hears about it once", async () => {
  expect(await like(world(), "ben", GAME)).toBe("liked");
  expect(await like(world(), "ben", GAME)).toBe("liked");
  expect(await like(world(), "tia", GAME)).toBe("liked");
  expect(await likeCounts(db, [GAME, OTHER])).toEqual(new Map([[GAME, 2]]));
  await unlike(db, "ben", GAME);
  await unlike(db, "ben", GAME);
  expect(await likeCounts(db, [GAME])).toEqual(new Map([[GAME, 1]]));
  await like(world(), "ben", GAME);
  expect(rows("select user_id, kind, share_id from notification where actor_id = 'ben'")).toEqual([
    { user_id: "ana", kind: "like", share_id: GAME },
  ]);
});

test("someone can like their own project, and hears nothing about it", async () => {
  expect(await like(world(), "ana", GAME)).toBe("liked");
  expect(await likeCounts(db, [GAME])).toEqual(new Map([[GAME, 1]]));
  expect(rows("select * from notification")).toEqual([]);
});

test("nobody can like a project that isn't shared", async () => {
  shared = [];
  expect(await like(world(), "ben", GAME)).toBe("gone");
  expect(await like(world(), "ben", "../ban/ana")).toBe("gone");
  shared = null;
  expect(await like(world(), "ben", GAME)).toBe("offline");
  expect(rows("select * from project_like")).toEqual([]);
  expect(rows("select * from notification")).toEqual([]);
});

test("children and an organization's members can't like, or be liked", async () => {
  for (const id of ["kid", "student"]) {
    asked = 0;
    shared = [project(GAME, "ana"), project(OTHER, id)];
    expect(await like(world(), id, GAME)).toBe("refused");
    expect(await like(world(), id, "x")).toBe("refused");
    expect(asked).toBe(0);
    expect(await like(world(), "ben", OTHER)).toBe("gone");
    expect(await likeState(db, standing, OTHER, id, "ben")).toBeNull();
  }
  expect(rows("select * from project_like")).toEqual([]);
});

test("likes have a limit each day, and the studio isn't asked past it", async () => {
  const day = Date.UTC(2026, 11, 24);
  sqlite.prepare("insert into ai_day values (?, ?)").run(`2026-12-24:like:ben`, LIKES_A_DAY - 1);
  expect(await like(world(day), "ben", GAME)).toBe("liked");
  asked = 0;
  expect(await like(world(day), "ben", OTHER)).toBe("often");
  expect(asked).toBe(0);
  await unlike(db, "ben", GAME);
  expect(await likeCounts(db, [GAME])).toEqual(new Map());
  expect(await like(world(day + 86_400_000), "ben", GAME)).toBe("liked");
});

test("the page says who can press the button", async () => {
  await like(world(), "ben", GAME);
  const state = (viewer?: string) => likeState(db, standing, GAME, "ana", viewer);
  expect(await state()).toEqual({ count: 1, liked: false, can: "sign-in" });
  expect(await state("ben")).toEqual({ count: 1, liked: true, can: "yes" });
  expect(await state("tia")).toEqual({ count: 1, liked: false, can: "yes" });
  expect(await state("ana")).toEqual({ count: 1, liked: false, can: "yes" });
  expect(await state("kid")).toEqual({ count: 1, liked: false, can: "no" });
  expect(await likeState(db, standing, GAME, undefined, "ben")).toBeNull();
});

test("the list has only someone's own likes, newest first, that are still shared", async () => {
  const names = async (id: string) => (await likedProjects(db, ask, id))?.map((p) => p.name);
  await like(world(1000), "ben", GAME);
  await like(world(2000), "ben", OTHER);
  await like(world(3000), "tia", GAME);
  expect(await names("ben")).toEqual(["Game h", "Game g"]);
  expect(await names("ana")).toEqual([]);
  expect(JSON.stringify(await likedProjects(db, ask, "ben"))).not.toMatch(/userId|createdAt/);
  shared = [project(GAME, "ana"), project(OTHER, "student")];
  expect(await names("ben")).toEqual(["Game g"]);
  shared = null;
  expect(await names("ben")).toBeUndefined();
});

test("deleting an account takes its likes", async () => {
  await like(world(), "ben", GAME);
  sqlite.exec("pragma foreign_keys = on; delete from user where id = 'ben'");
  expect(await likeCounts(db, [GAME])).toEqual(new Map());
});
