import { describe, expect, it, vi } from "vite-plus/test";
import {
  blockedBy,
  blockPerson,
  followOfficial,
  followPerson,
  FOLLOWS_A_DAY,
  listOf,
  mayMeet,
  MOST_FOLLOWS,
  PAGE,
  peopleData,
  peopleOn,
  removeFollower,
  unblockNamed,
  unblockPerson,
  unfollowPerson,
} from "../src/lib/server/follows.ts";
import { viewProfile } from "../src/lib/server/viewProfile.ts";
import { NOW, OUT, world, type World } from "./people.ts";

const now = vi.hoisted(() => ({ world: null as World | null }));
vi.mock("void/db", async (original) => {
  const real = await original<typeof import("void/db")>();
  return Object.defineProperty({ ...real }, "db", { get: () => now.world!.db });
});
// It runs only in Cloudflare.
vi.mock("../src/lib/server/textModel.ts", () => ({ checker: null }));
vi.mock("../src/lib/server/auth.ts", () => ({
  auth: () => ({
    $context: Promise.resolve({
      adapter: {
        findMany: async ({ where }: { where: { value: string }[] }) =>
          now
            .world!.sqlite.prepare("select * from ban where user_id = ?")
            .all(where[0]!.value)
            .map((row) => ({
              kind: row.kind,
              reason: row.reason,
              createdAt: new Date(row.created_at as number),
              until: row.until ? new Date(row.until as number) : null,
              liftedAt: row.lifted_at ? new Date(row.lifted_at as number) : null,
            })),
      },
    }),
  }),
}));

const names = async (w: World, viewer: string, of: string, list: "followers" | "following") =>
  (await listOf(w.db, viewer, of, list, 1, NOW))?.people.map((p) => p.username) ?? null;
const on = async (w: World, viewer: string | null, owner: string) => {
  const found = await peopleOn(w.db, viewer, owner, NOW);
  if (found.gone) throw new Error("gone");
  return found;
};
const go = (w: World, viewer: string, username: string) =>
  followPerson(w.db, viewer, username, NOW);

it("starts a new account out following @Sprocket, but not a child's", async () => {
  const w = await world("adult", "kid");
  now.world = w;
  await followOfficial(w.db, { id: "adult", ageGroup: "adult" });
  w.run(
    "insert or ignore into user (id, name, email, email_verified, handle, age_group, created_at, updated_at) values ('sprocket-team', '', 'us', 1, 'Sprocket', 'adult', 1, 1)",
  );
  await followOfficial(w.db, { id: "adult", ageGroup: "adult" });
  await followOfficial(w.db, { id: "kid", ageGroup: "child" });
  expect(w.sqlite.prepare("select follower_id, followed_id from follow").all()).toEqual([
    { follower_id: "adult", followed_id: "sprocket-team" },
  ]);
});

describe("who takes part", () => {
  it("is the same in a list as for one person", async () => {
    const w = await world("adult", "teen", "none", "child", "member", "waiting", "teacher");
    now.world = w;
    for (const id of ["banned", "unbanned", "was", "week"])
      w.run(
        "insert into user (id, name, email, email_verified, handle, age_group, created_at, updated_at) values (?, '', ?, 1, ?, 'adult', 1, 1)",
        id,
        id,
        id,
      );
    w.age("teen", "teen");
    w.age("none", null);
    w.age("child", "child");
    w.organization("school");
    w.organization("new", "pending");
    w.join("school", "member");
    w.join("school", "teacher", "instructor");
    w.join("new", "waiting");
    w.ban("banned");
    w.ban("unbanned", "account", null, 1);
    w.ban("was", "account", 1);
    w.ban("week", "sharing");
    const { standingOf } = await import("../src/lib/server/standing.ts");
    const answers: Record<string, boolean> = {};
    for (const { id } of w.all("select id from user") as { id: string }[]) {
      answers[id] = await mayMeet(w.db, id);
      expect([id, answers[id]]).toEqual([id, (await standingOf(id)).meets]);
    }
    expect(
      Object.keys(answers)
        .filter((id) => !answers[id])
        .sort(),
    ).toEqual(["banned", "child", "member"]);
  });

  for (const [who, make] of Object.entries(OUT))
    it(`leaves out ${who}, on both sides`, async () => {
      const w = await world("ana", "ben", "out");
      w.follow("out", "ana");
      w.follow("ana", "out");
      w.follow("ben", "ana");
      make(w, "out");
      expect(await go(w, "out", "ben")).toBe("refused");
      expect(await blockPerson(w.db, "out", "ben", NOW)).toBe("refused");
      expect(await go(w, "ben", "out")).toBe("missing");
      expect(await names(w, "out", "ana", "followers")).toBeNull();
      expect(await names(w, "ana", "out", "followers")).toBeNull();
      expect(await names(w, "ana", "ana", "followers")).toEqual(["ben"]);
      expect(await names(w, "ana", "ana", "following")).toEqual([]);
      expect((await on(w, null, "ana")).counts).toEqual({ followers: 1, following: 0 });
      expect((await on(w, "out", "ana")).relation).toBeNull();
    });
});

describe("following", () => {
  it("goes one way until both do it", async () => {
    const w = await world("ana", "ben");
    expect(await go(w, "ana", "ben")).toBe("done");
    expect(await go(w, "ana", "ben")).toBe("done");
    expect((await on(w, "ana", "ben")).relation).toMatchObject({
      following: true,
      followsYou: false,
      friends: false,
    });
    expect((await on(w, "ben", "ana")).relation).toMatchObject({
      following: false,
      followsYou: true,
    });
    await go(w, "ben", "ana");
    expect((await on(w, "ana", "ben")).relation?.friends).toBe(true);
    expect((await listOf(w.db, "ana", "ana", "followers", 1, NOW))?.people).toEqual([
      { username: "ben", color: "gray", badge: null, friends: true, online: false },
    ]);
    await unfollowPerson(w.db, "ana", "ben");
    expect((await on(w, "ana", "ben")).relation).toMatchObject({
      friends: false,
      followsYou: true,
    });
    await removeFollower(w.db, "ana", "ben");
    expect(w.all("select * from follow")).toEqual([]);
  });

  it("isn't for yourself, or for nobody", async () => {
    const w = await world("ana");
    expect(await go(w, "ana", "ana")).toBe("missing");
    expect(await go(w, "ana", "nobody")).toBe("missing");
  });

  it("keeps what's behind a hidden profile, and shows it to nobody", async () => {
    const w = await world("ana", "tim", "cat");
    w.age("tim", "teen");
    expect(await go(w, "ana", "tim")).toBe("missing");
    w.show("tim", true);
    expect(await go(w, "ana", "tim")).toBe("done");
    await go(w, "tim", "ana");
    expect(await names(w, "cat", "ana", "followers")).toEqual(["tim"]);
    w.show("tim", false);
    expect(await names(w, "ana", "ana", "followers")).toEqual([]);
    expect(await names(w, "ana", "tim", "followers")).toBeNull();
    expect((await on(w, null, "ana")).counts).toEqual({ followers: 0, following: 0 });
    // It doesn't tell the hidden one about friends either.
    expect((await on(w, "tim", "ana")).relation).toMatchObject({ following: true, friends: false });
    w.show("tim", true);
    expect(await names(w, "ana", "ana", "following")).toEqual(["tim"]);
  });

  it("lists the newest first, a page at a time, without dates", async () => {
    const people = Array.from({ length: PAGE + 2 }, (_, i) => `p${String(i).padStart(2, "0")}`);
    const w = await world("ana", ...people);
    people.forEach((id, i) => w.follow(id, "ana", i + 1));
    const first = await listOf(w.db, "ana", "ana", "followers", 1, NOW);
    expect(first).toMatchObject({ mine: true, more: true });
    expect(first!.people.map((p) => p.username)).toEqual(people.toReversed().slice(0, PAGE));
    expect(Object.keys(first!.people[0]!).sort()).toEqual([
      "badge",
      "color",
      "friends",
      "online",
      "username",
    ]);
    const second = await listOf(w.db, "ana", "ana", "followers", 2, NOW);
    expect(second).toMatchObject({ more: false });
    expect(second!.people.map((p) => p.username)).toEqual(["p01", "p00"]);
  });

  it("stops someone who repeats it, and starts again the next day", async () => {
    const w = await world("ana", "ben");
    for (let i = 0; i < FOLLOWS_A_DAY; i++) {
      expect(await go(w, "ana", "ben")).toBe("done");
      await unfollowPerson(w.db, "ana", "ben");
    }
    expect(await go(w, "ana", "ben")).toBe("limit");
    expect(w.all("select * from follow")).toEqual([]);
    expect(w.all("select used from ai_day")).toEqual([{ used: FOLLOWS_A_DAY }]);
    expect(w.all("select kind from notification")).toEqual([{ kind: "follow" }]);
    expect(await followPerson(w.db, "ana", "ben", NOW + 24 * 60 * 60_000)).toBe("done");
  });

  it("has a most", async () => {
    const people = Array.from({ length: MOST_FOLLOWS }, (_, i) => `p${i}`);
    const w = await world("ana", "ben", ...people);
    for (const id of people) w.follow("ana", id);
    expect(await go(w, "ana", "ben")).toBe("full");
  });
});

describe("blocking", () => {
  it("ends both follows, and hides the blocker from the blocked one", async () => {
    const w = await world("ana", "ben", "cat");
    for (const [a, b] of [
      ["ana", "ben"],
      ["ben", "ana"],
      ["ana", "cat"],
      ["ben", "cat"],
    ])
      await go(w, a!, b!);
    expect(await blockPerson(w.db, "ana", "ben", NOW)).toBe("done");
    expect(w.all("select follower_id from follow order by 1")).toEqual([
      { follower_id: "ana" },
      { follower_id: "ben" },
    ]);
    expect(await peopleOn(w.db, "ben", "ana", NOW)).toEqual({ gone: true });
    expect(await go(w, "ben", "ana")).toBe("missing");
    expect(await blockPerson(w.db, "ben", "ana", NOW)).toBe("missing");
    expect(await names(w, "ben", "ana", "followers")).toBeNull();
    // Someone else's list would give the blocker away.
    expect(await names(w, "ben", "cat", "followers")).toEqual(["ben"]);
    expect((await on(w, "ben", "cat")).counts.followers).toBe(1);
    expect((await on(w, null, "cat")).counts.followers).toBe(2);

    expect((await on(w, "ana", "ben")).relation).toMatchObject({ blocked: true, friends: false });
    expect(await go(w, "ana", "ben")).toBe("missing");
    expect(await blockedBy(w.db, "ana", NOW)).toEqual([
      { id: "ben", username: "ben", color: "gray" },
    ]);
    await unblockNamed(w.db, "ana", "ben");
    expect(await go(w, "ben", "ana")).toBe("done");
  });

  it("doesn't lead to someone who hid or changed their name", async () => {
    const w = await world("ana", "ben");
    await blockPerson(w.db, "ana", "ben", NOW);
    w.run("update user set handle = 'new_name' where id = 'ben'");
    w.show("ben", false);
    expect(await blockedBy(w.db, "ana", NOW)).toEqual([
      { id: "ben", username: null, color: "gray" },
    ]);
    expect((await peopleData(w.db, "ana", NOW)).blocked).toEqual(["Hidden profile"]);
    await unblockPerson(w.db, "ana", "ben");
    expect(w.all("select * from block")).toEqual([]);
  });

  it("only takes away your own blocks", async () => {
    const w = await world("ana", "ben");
    w.block("ana", "ben");
    await unblockPerson(w.db, "ben", "ana");
    await unblockPerson(w.db, "ben", "ben");
    expect(w.all("select user_id from block")).toEqual([{ user_id: "ana" }]);
  });
});

// The profile page and the card over a name both show only what this returns.
describe("viewing a profile", () => {
  it.each(Object.entries(OUT))("shows nothing of %s to anyone else", async (_, leave) => {
    const w = await world("a", "b");
    now.world = w;
    leave(w, "b");
    w.show("b", true);
    expect(await viewProfile("b", "a")).toBeNull();
    expect(await viewProfile("b", null)).toBeNull();
  });

  it("shows a hidden profile only to its owner", async () => {
    const w = await world("a", "b");
    now.world = w;
    w.show("b", false);
    expect(await viewProfile("b", "a")).toBeNull();
    expect(await viewProfile("b", null)).toBeNull();
    expect((await viewProfile("b", "b"))?.mine).toBe(true);
  });

  it("shows a teen's only after they turn it on, and never a bio", async () => {
    const w = await world("a", "b");
    now.world = w;
    w.age("b", "teen");
    expect(await viewProfile("b", "a")).toBeNull();
    w.run("update user set profile = ? where id = 'b'", JSON.stringify({ shown: true, bio: "Hi" }));
    expect((await viewProfile("b", "a"))?.found.bio).toBe("");
  });

  it("looks the same as no profile to someone its owner blocked", async () => {
    const w = await world("a", "b");
    now.world = w;
    w.block("b", "a");
    expect(await viewProfile("b", "a")).toBeNull();
    expect(await viewProfile("nobody", "a")).toBeNull();
    // The one who blocked can still open it, to unblock.
    expect((await viewProfile("a", "b"))?.relation?.blocked).toBe(true);
  });

  it("has counts, and nothing about them and the viewer, for someone signed out", async () => {
    const w = await world("a", "b");
    now.world = w;
    w.follow("a", "b");
    const seen = await viewProfile("b", null);
    expect(seen?.counts).toEqual({ followers: 1, following: 0 });
    expect(seen?.relation).toBeNull();
  });
});
