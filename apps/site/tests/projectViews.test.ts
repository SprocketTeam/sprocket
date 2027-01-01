import { beforeEach, expect, test } from "vite-plus/test";
import { siteCleanup, VIEW_DAYS } from "../src/lib/server/cleanup.ts";
import {
  forgetView,
  forgetViews,
  HISTORY_PAGE,
  recordView,
  setKeepsViews,
  viewData,
  viewedProjects,
  VIEWS_A_DAY,
} from "../src/lib/server/projectViews.ts";
import type { SharedNow } from "../src/lib/server/sharedProjects.ts";
import { NOW, OUT, world, type World } from "./people.ts";

const id = (n: number) => String(n).replace(/[01]/g, "z").padStart(20, "a");
const [ONE, TWO] = [id(2), id(3)];
const DAY = 24 * 60 * 60 * 1000;

let w: World;
let gone: string[];
let asked: number;
const ask = async (ids: string[]): Promise<SharedNow[]> => {
  asked++;
  return ids
    .filter((one) => !gone.includes(one))
    .map((one) => ({
      id: one,
      name: `Game ${one}`,
      userId: "ana",
      username: "ana",
      audience: "public",
      updatedAt: 1,
    }));
};
const open = (who: string, share: string, at = NOW) => recordView(w.db, ask, who, share, at);
const rows = () => w.all("select * from project_view order by user_id, share_id");
const names = async (who = "ben", page = 1) =>
  (await viewedProjects(w.db, ask, who, page)).projects?.map((project) => project.id);

beforeEach(async () => {
  w = await world("ana", "ben");
  gone = [];
  asked = 0;
});

test("each project is there once, with the last time, newest first", async () => {
  await open("ben", ONE);
  await open("ben", TWO, NOW + 1);
  expect(await names()).toEqual([TWO, ONE]);
  asked = 0;
  await open("ben", ONE, NOW + 2);
  expect(asked).toBe(0);
  expect(await names()).toEqual([ONE, TWO]);
  expect(await names("ana")).toEqual([]);
});

for (const [who, make] of Object.entries(OUT))
  test(`${who} has no history`, async () => {
    make(w, "ben");
    await open("ben", ONE);
    expect(rows()).toEqual([]);
  });

test("only a project that's shared now is kept", async () => {
  gone = [ONE];
  await open("ben", ONE);
  await open("ben", "../ana");
  await recordView(w.db, async () => null, "ben", TWO, NOW);
  expect(rows()).toEqual([]);
});

test("nothing new is kept after they turn it off, and what's there stays", async () => {
  await open("ben", ONE);
  await setKeepsViews(w.db, "ben", false);
  await open("ben", ONE, NOW + 5);
  await open("ben", TWO);
  expect(rows()).toEqual([{ user_id: "ben", share_id: ONE, viewed_at: NOW }]);
  expect(await viewData(w.db, "ben")).toEqual({
    keepsHistory: false,
    history: [{ id: ONE, openedAt: new Date(NOW).toISOString() }],
  });
  await setKeepsViews(w.db, "ben", true);
  await open("ben", TWO);
  expect(rows()).toHaveLength(2);
});

test("they can remove one, or all of theirs", async () => {
  for (const who of ["ana", "ben"]) for (const share of [ONE, TWO]) await open(who, share);
  await forgetView(w.db, "ben", ONE);
  expect(await names()).toEqual([TWO]);
  await forgetViews(w.db, "ben");
  expect(await names()).toEqual([]);
  expect(await names("ana")).toHaveLength(2);
});

test("a page has only its part, and one that isn't shared now is left out", async () => {
  for (let n = 0; n <= HISTORY_PAGE; n++)
    w.run("insert into project_view values ('ben', ?, ?)", `a${id(n).slice(1)}x${n}`, n);
  const first = await viewedProjects(w.db, ask, "ben");
  expect([first.projects?.length, first.more, first.any]).toEqual([HISTORY_PAGE, true, true]);
  expect(await names("ben", 2)).toHaveLength(1);
  gone = first.projects!.map((project) => project.id);
  expect(await viewedProjects(w.db, ask, "ben")).toEqual({ any: true, more: true, projects: [] });
});

test("new ones have a limit each day", async () => {
  w.run("insert into ai_day values (?, ?)", `2026-12-24:view:ben`, VIEWS_A_DAY);
  await open("ben", ONE);
  expect([asked, rows()]).toEqual([0, []]);
  await open("ben", ONE, NOW + DAY);
  expect(rows()).toHaveLength(1);
});

test("the daily job deletes them after a year", async () => {
  await open("ben", ONE, NOW - (VIEW_DAYS + 1) * DAY);
  await open("ana", ONE, NOW - (VIEW_DAYS - 1) * DAY);
  await open("ben", TWO);
  expect(await siteCleanup(w.db, NOW).projectViews!()).toBe(1);
  expect(rows().map((row) => row.user_id)).toEqual(["ana", "ben"]);
});
