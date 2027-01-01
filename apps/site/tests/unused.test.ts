import { beforeEach, expect, test, vi } from "vite-plus/test";
import type { Mail } from "../src/lib/server/email.ts";
import {
  deleteUnused,
  markUsed,
  setUnusedYears,
  unusedYearsOf,
  warnUnused,
} from "../src/lib/server/unused.ts";
import { NOW, world, type World } from "./people.ts";

const DAY = 24 * 60 * 60 * 1000;
const YEAR = 365 * DAY;

let w: World;
let mail: Mail[];
let forgotten: string[];
beforeEach(async () => {
  w = await world("ana", "ben");
  mail = [];
  forgotten = [];
});

const at = (now: number) => ({
  db: w.db,
  now,
  origin: "http://site.test",
  send: async (sent: Mail) => void mail.push(sent),
  forget: async (id: string) => !!forgotten.push(id),
});
const people = () => w.all("select id from user order by id").map((row) => row.id);

test("nobody is warned or deleted unless they asked, however long they're away", async () => {
  expect(await warnUnused(at(NOW + 50 * YEAR))).toBe(0);
  expect(await deleteUnused(at(NOW + 50 * YEAR))).toBe(0);
  await markUsed(w.db, "ana", NOW);
  expect(w.all("select * from unused_account")).toEqual([]);
});

test("one email 30 days before, then the account goes, and only that one", async () => {
  await setUnusedYears(w.db, "ana", 1, NOW);
  await setUnusedYears(w.db, "ben", 2, NOW);
  expect(await warnUnused(at(NOW + 330 * DAY))).toBe(0);
  const warned = NOW + 336 * DAY;
  expect(await warnUnused(at(warned))).toBe(1);
  expect(mail[0]).toMatchObject({ to: "ana@example.com", kind: "notice" });
  expect(await warnUnused(at(warned + DAY))).toBe(0);
  expect(await deleteUnused(at(warned + 29 * DAY))).toBe(0);
  expect(await deleteUnused(at(warned + 30 * DAY))).toBe(1);
  expect([forgotten, people()]).toEqual([["ana"], ["ben"]]);
  expect(w.all("select user_id from unused_account")).toEqual([{ user_id: "ben" }]);
});

test("a late email still gives 30 days", async () => {
  await setUnusedYears(w.db, "ana", 1, NOW);
  const late = NOW + 3 * YEAR;
  expect(await deleteUnused(at(late))).toBe(0);
  await warnUnused(at(late));
  expect(await deleteUnused(at(late + 29 * DAY))).toBe(0);
  expect(await deleteUnused(at(late + 30 * DAY))).toBe(1);
});

test("coming back after the email keeps the account, and starts the time again", async () => {
  await setUnusedYears(w.db, "ana", 1, NOW);
  await warnUnused(at(NOW + 340 * DAY));
  await markUsed(w.db, "ana", NOW + 341 * DAY);
  expect(await deleteUnused(at(NOW + 380 * DAY))).toBe(0);
  expect(await warnUnused(at(NOW + 380 * DAY))).toBe(0);
  expect(await warnUnused(at(NOW + 341 * DAY + 340 * DAY))).toBe(1);
});

test("someone who comes back while the job runs is kept", async () => {
  for (const id of ["ana", "ben"]) await setUnusedYears(w.db, id, 1, NOW);
  await warnUnused(at(NOW + YEAR));
  const now = NOW + YEAR + 31 * DAY;
  const forget = async (id: string) => {
    await markUsed(w.db, id === "ana" ? "ben" : "ana", now);
    return true;
  };
  expect(await deleteUnused({ ...at(now), forget })).toBe(1);
  expect(people()).toHaveLength(1);
});

test("the account stays when the studio didn't delete its part", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await setUnusedYears(w.db, "ana", 1, NOW);
  await warnUnused(at(NOW + YEAR));
  const now = NOW + YEAR + 31 * DAY;
  expect(await deleteUnused({ ...at(now), forget: async () => false })).toBe(0);
  expect(people()).toEqual(["ana", "ben"]);
});

test("an email that didn't go out isn't counted as a warning", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await setUnusedYears(w.db, "ana", 1, NOW);
  const send = () => Promise.reject(new Error("full"));
  expect(await warnUnused({ ...at(NOW + YEAR), send })).toBe(0);
  expect(await deleteUnused(at(NOW + 2 * YEAR))).toBe(0);
});

test("a ban stops the time, because they can't sign in", async () => {
  await setUnusedYears(w.db, "ana", 1, NOW);
  await warnUnused(at(NOW + YEAR));
  w.ban("ana");
  expect(await deleteUnused(at(NOW + YEAR + 31 * DAY))).toBe(0);
});

test("a child can't turn it on, and it needs a verified email", async () => {
  w.age("ana", "child");
  w.run("update user set email_verified = 0 where id = 'ben'");
  expect(await setUnusedYears(w.db, "ana", 1, NOW)).toBe("child");
  expect(await setUnusedYears(w.db, "ben", 1, NOW)).toBe("email");
});

test("Never forgets the date too", async () => {
  await setUnusedYears(w.db, "ana", 4, NOW);
  expect(await unusedYearsOf(w.db, "ana")).toBe(4);
  await setUnusedYears(w.db, "ana", null, NOW);
  expect(w.all("select * from unused_account")).toEqual([]);
});
