import { createDb } from "void/db";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import {
  cloudProject,
  lessonProgress,
  rateLimit,
  shareDay,
  sharingBan,
  shareReport,
} from "../db/schema.ts";
import { dayOf } from "@sprocket/course";
import { runSteps, studioCleanup } from "../src/cleanup.ts";
import { memoryD1 } from "./d1.ts";

const NOW = Date.parse("2027-06-15T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const HOUR = Math.floor(NOW / (60 * 60 * 1000));
const MONTH = 2027 * 12 + 5;
const at = (days: number) => new Date(NOW + days * DAY);

let db: ReturnType<typeof createDb>;
const run = () => runSteps(studioCleanup(db, NOW, { delete: async () => {} }));

beforeEach(() => {
  db = createDb(memoryD1() as never);
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("the studio's daily job", () => {
  test("old counts go, and this month's budgets stay", async () => {
    const rows: [string, number][] = [
      ["visitor:old", HOUR - 25],
      ["check:u", HOUR - 500],
      ["visitor:new", HOUR - 24],
      ["cloud:u", HOUR],
      ["r2:read", MONTH],
      ["r2:write", MONTH - 1],
      ["match", MONTH],
      ["match:share", MONTH - 2],
      // Something new with another kind of window is left alone.
      ["daily:thing", 20_000],
    ];
    await db.insert(rateLimit).values(rows.map(([key, window]) => ({ key, window, count: 1 })));
    expect((await run()).rateLimits).toBe(4);
    const kept = await db.select({ key: rateLimit.key }).from(rateLimit).orderBy(rateLimit.key);
    expect(kept.map((r) => r.key)).toEqual([
      "cloud:u",
      "daily:thing",
      "match",
      "r2:read",
      "visitor:new",
    ]);
  });

  test("every mark of a visitor goes, and a day's views after a year", async () => {
    await db
      .insert(rateLimit)
      .values([
        ...Array.from({ length: 1200 }, (_, i) => ({ key: `seen:${i}`, window: HOUR, count: 1 })),
        { key: "share:u", window: HOUR, count: 1 },
      ]);
    const day = dayOf(NOW);
    await db.insert(shareDay).values([
      { shareId: "a", day: day - 366, views: 3 },
      { shareId: "a", day: day - 365, views: 4 },
      { shareId: "b", day, views: 5 },
    ]);
    expect(await run()).toMatchObject({ seenVisitors: 1200, viewDays: 1 });
    expect((await db.select().from(rateLimit)).map(({ key }) => key)).toEqual(["share:u"]);
    expect(
      (await db.select().from(shareDay)).map(({ views }) => views).toSorted((a, b) => a - b),
    ).toEqual([4, 5]);
  });

  test("resolved reports go after a year, and open ones stay", async () => {
    const report = (id: string, resolvedAt: Date | null) => ({
      id,
      shareId: "s",
      version: 1,
      reason: "other",
      createdAt: at(-900),
      resolvedAt,
    });
    await db
      .insert(shareReport)
      .values([report("old", at(-366)), report("recent", at(-364)), report("open", null)]);
    await run();
    const kept = await db.select({ id: shareReport.id }).from(shareReport).orderBy(shareReport.id);
    expect(kept.map((r) => r.id)).toEqual(["open", "recent"]);
  });

  test("a sharing ban goes once it ends, and nothing of anyone's work does", async () => {
    const banned = (userId: string, until: Date | null) => ({ userId, until, createdAt: at(-30) });
    await db
      .insert(sharingBan)
      .values([banned("over", at(-1)), banned("running", at(1)), banned("standing", null)]);
    await db
      .insert(cloudProject)
      .values({ userId: "over", projectId: "p", name: "Game", size: 1, updatedAt: at(-900) });
    await db
      .insert(lessonProgress)
      .values({ userId: "over", lessonId: "l", version: "1", updatedAt: at(-900) });
    await run();
    const kept = await db
      .select({ id: sharingBan.userId })
      .from(sharingBan)
      .orderBy(sharingBan.userId);
    expect(kept.map((r) => r.id)).toEqual(["running", "standing"]);
    expect(await db.select().from(cloudProject)).toHaveLength(1);
    expect(await db.select().from(lessonProgress)).toHaveLength(1);
  });
});
