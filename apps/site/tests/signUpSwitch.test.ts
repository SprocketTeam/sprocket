import { expect, it } from "vite-plus/test";
import { closeSignUps, openSignUps, signUpsClosed } from "../src/lib/server/signUpSwitch.ts";
import { database } from "./database.ts";

const DAY = 24 * 60 * 60 * 1000;

it("closes and opens, and people whose invitation still held go back in line", async () => {
  const { sqlite, db } = await database();
  const add = sqlite.prepare("insert into waitlist values (?, ?, ?, ?)");
  add.run("a", "a@example.com", 1, Date.now() - DAY);
  add.run("b", "b@example.com", 2, Date.now() - 9 * DAY);
  expect(await signUpsClosed(db)).toBe(false);
  await closeSignUps(db);
  await closeSignUps(db);
  expect(await signUpsClosed(db)).toBe(true);
  expect(sqlite.prepare("select id from waitlist where invited_at is null").all()).toEqual([
    { id: "a" },
  ]);
  await openSignUps(db);
  expect(await signUpsClosed(db)).toBe(false);
});
