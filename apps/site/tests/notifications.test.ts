import { describe, expect, it } from "vite-plus/test";
import { blockPerson, followPerson, unfollowPerson } from "../src/lib/server/follows.ts";
import {
  markRead,
  notificationsOf,
  PAGE,
  projectNames,
  unreadCount,
} from "../src/lib/server/notifications.ts";
import { notify } from "../src/lib/server/notify.ts";
import { NOW, OUT, world, type World } from "./people.ts";

const list = async (w: World, id = "ana") => {
  const found = await notificationsOf(w.db, id, 1, NOW);
  const unread = await unreadCount(w.db, id, NOW);
  expect(unread).toBe(found && found.items.filter((n) => !n.read).length);
  return found?.items.map((n) => `${n.username} ${n.kind}`) ?? null;
};

/** Ben follows Ana, likes her project, and comments on it. */
async function busy() {
  const w = await world("ana", "ben", "cat");
  await followPerson(w.db, "ben", "ana", NOW);
  const about = { userId: "ana", actorId: "ben", shareId: "s1" };
  w.run("insert into project_like values ('s1', 'ben', 1)");
  await notify(w.db, { kind: "like", ...about, now: NOW + 1 });
  w.run("insert into comment values ('c1', 's1', 'ben', 'hi', 'shown', 1)");
  await notify(w.db, { kind: "comment", ...about, commentId: "c1", now: NOW + 2 });
  return w;
}
const ALL = ["ben comment", "ben like", "ben follow"];

describe("notifications", () => {
  it("say who did what, newest first", async () => {
    const w = await busy();
    expect(await list(w)).toEqual(ALL);
    expect(await list(w, "ben")).toEqual([]);
  });

  it("leave out someone blocked, whoever blocked", async () => {
    const w = await busy();
    await blockPerson(w.db, "ana", "ben", NOW);
    expect(await list(w)).toEqual([]);
    await notify(w.db, { kind: "like", userId: "ana", actorId: "ben", shareId: "s2" });
    expect(w.all("select * from notification where share_id = 's2'")).toEqual([]);
    const other = await busy();
    other.block("ben", "ana");
    expect(await list(other)).toEqual([]);
  });

  it("leave out someone whose profile is hidden", async () => {
    const w = await busy();
    w.show("ben", false);
    expect(await list(w)).toEqual([]);
  });

  for (const [who, make] of Object.entries(OUT))
    it(`leave out ${who}, who has none either`, async () => {
      const w = await busy();
      make(w, "ben");
      expect(await list(w)).toEqual([]);
      expect(await list(w, "ben")).toBeNull();
    });

  it("go away with the follow, the like, or the comment", async () => {
    const w = await busy();
    w.run("update comment set state = 'waiting'");
    expect(await list(w)).toEqual(["ben like", "ben follow"]);
    w.run("delete from project_like");
    expect(await list(w)).toEqual(["ben follow"]);
    await unfollowPerson(w.db, "ben", "ana");
    expect(await list(w)).toEqual([]);
  });

  it("never tell a teen about comments", async () => {
    const w = await busy();
    w.age("ana", "teen");
    expect(await list(w)).toEqual(["ben like", "ben follow"]);
  });

  it("are read one at a time or up to a moment, and only by their owner", async () => {
    const w = await busy();
    const { items } = (await notificationsOf(w.db, "ana", 1, NOW))!;
    await markRead(w.db, "cat", { id: items[0]!.id });
    await markRead(w.db, "cat", { until: NOW + 10 });
    expect(await unreadCount(w.db, "ana", NOW)).toBe(3);
    await markRead(w.db, "ana", { id: items[0]!.id });
    expect(await unreadCount(w.db, "ana", NOW)).toBe(2);
    await markRead(w.db, "ana", { until: NOW });
    expect(await unreadCount(w.db, "ana", NOW)).toBe(1);
  });

  it("come a page at a time", async () => {
    const people = Array.from({ length: PAGE + 1 }, (_, i) => `p${i}`);
    const w = await world("ana", ...people);
    for (const id of people) await followPerson(w.db, id, "ana", NOW);
    expect(await notificationsOf(w.db, "ana", 1, NOW)).toMatchObject({ more: true });
    expect((await notificationsOf(w.db, "ana", 2, NOW))!.items).toHaveLength(1);
  });
});

it("asks the studio for each project's name once", async () => {
  const asked: string[][] = [];
  const project = {
    id: "s1",
    name: "Maze",
    userId: "ana",
    username: "ana",
    audience: "public" as const,
  };
  const names = await projectNames(
    async (ids) => {
      asked.push(ids);
      return [{ ...project, updatedAt: 1 }];
    },
    ["s1", "", "s1", "s2"],
  );
  expect(names).toEqual(new Map([["s1", "Maze"]]));
  expect(asked).toEqual([["s1", "s2"]]);
  expect(await projectNames(async () => null, ["s1"])).toBeNull();
});
