import { dayOf, type SharedViews } from "@sprocket/course";
import { beforeEach, expect, test } from "vite-plus/test";
import { changeOf, counted, topOf } from "../src/lib/activity/series.ts";
import { activityOf, type AskViews } from "../src/lib/server/activity.ts";
import type { Database } from "../src/lib/server/notify.ts";
import { projectLike } from "../db/schema.ts";
import { addPerson, database } from "./database.ts";

const NOW = Date.parse("2027-01-10T12:00:00Z");
const TODAY = dayOf(NOW);
const HOP = "h".repeat(20);
const RUN = "r".repeat(20);

let db: Database;
let asked: [string, number][];
let shares: SharedViews[] | null;
const ask: AskViews = async (userId, from) => {
  asked.push([userId, from]);
  return shares;
};
const of = (likes = true) => activityOf(db, ask, { userId: "ana", likes }, 7, NOW);

beforeEach(async () => {
  const made = await database();
  ({ db } = made);
  asked = [];
  for (const id of ["ana", "ben", "cat", "dan"]) addPerson(made.sqlite, id);
  shares = [
    {
      id: HOP,
      name: "Hop",
      number: 4,
      views: 90,
      days: [
        [TODAY - 13, 2],
        [TODAY - 7, 3],
        [TODAY - 6, 10],
        [TODAY, 1],
      ],
    },
    { id: RUN, name: "Run", views: 5, days: [[TODAY, 4]] },
  ];
  const like = (shareId: string, userId: string, days: number) => ({
    shareId,
    userId,
    createdAt: new Date(NOW - days * 86_400_000),
  });
  await db
    .insert(projectLike)
    .values([like(HOP, "ben", 0), like(HOP, "cat", 8), like(HOP, "dan", 60), like(RUN, "ben", 1)]);
});

test("a period has each day's total, and what came before it", async () => {
  const activity = (await of())!;
  expect(asked).toEqual([["ana", TODAY - 13]]);
  expect(activity.first).toBe(TODAY - 6);
  expect(activity.views).toEqual({ days: [10, 0, 0, 0, 0, 0, 5], total: 15, before: 5 });
  expect(activity.likes).toEqual({ days: [0, 0, 0, 0, 0, 1, 1], total: 2, before: 1 });
  expect(activity.projects).toEqual([
    { id: HOP, name: "Hop", number: 4, views: 11, likes: 1, allViews: 90, allLikes: 3 },
    { id: RUN, name: "Run", number: undefined, views: 4, likes: 1, allViews: 5, allLikes: 1 },
  ]);
});

test("nobody's likes show for an account that can't have them", async () => {
  const activity = (await of(false))!;
  expect(activity.likes).toBeNull();
  expect(activity.projects.map(({ allLikes }) => allLikes)).toEqual([0, 0]);
});

test("a studio that doesn't answer isn't the same as no projects", async () => {
  shares = null;
  expect(await of()).toBeNull();
  shares = [];
  expect((await of())!.projects).toEqual([]);
});

test("the change says how many, not a percentage", () => {
  const change = (total: number, before: number) => changeOf({ days: [], total, before }, 28);
  expect(change(1200, 100)).toEqual({ way: 1, text: "1,100 more than in the 28 days before" });
  expect(change(1, 4)).toEqual({ way: -1, text: "3 fewer than in the 28 days before" });
  expect(change(0, 0)).toEqual({ way: 0, text: "The same as in the 28 days before" });
  expect([counted(1, "view"), counted(0, "view")]).toEqual(["1 view", "0 views"]);
});

test("the top of the chart is a round number that fits every day", () => {
  expect([0, 4, 5, 11, 70, 999, 1001].map((n) => topOf([n, 0]))).toEqual([
    4, 4, 6, 20, 80, 1000, 2000,
  ]);
});
