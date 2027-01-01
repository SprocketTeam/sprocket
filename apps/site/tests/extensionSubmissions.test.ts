import { expect, test } from "vite-plus/test";
import { readSubmission } from "../src/lib/extensions/fields.ts";
import {
  answerSubmission,
  MOST_WAITING,
  publishersOf,
  submissionsOf,
  submitExtension,
  withdrawSubmission,
} from "../src/lib/server/extensionSubmissions.ts";
import { submissionsPage } from "../src/lib/server/staffLists.ts";
import { world, type World } from "./people.ts";

const waitingSubmissions = async (db: World["db"]) =>
  (await submissionsPage(db, { view: "waiting", text: "", page: 1 })).submissions;

const fields = (n = 1) => ({
  name: `Dice ${n}`,
  url: `https://example.org/dice${n}.ts`,
  repository: "https://github.com/ana/dice",
  notes: "Rolls dice.",
});

test("only a secure address of a script is taken", () => {
  expect(readSubmission({ ...fields(), name: " Dice 1 " })).toEqual({ fields: fields() });
  for (const url of [
    "http://example.org/dice.ts",
    "javascript:alert(1)//.ts",
    "https://example.org/dice.html",
    "https://user:pass@example.org/dice.ts",
    "dice.ts",
  ])
    expect(readSubmission({ ...fields(), url })).toHaveProperty("problem");
  expect(readSubmission({ ...fields(), repository: "javascript:alert(1)" })).toHaveProperty(
    "problem",
  );
  expect(readSubmission(null)).toHaveProperty("problem");
});

test("the same file waits once, and only a few wait at a time", async () => {
  const { db } = await world("ana", "ben");
  expect(await submitExtension(db, "ana", fields())).toBeUndefined();
  expect(await submitExtension(db, "ana", fields())).toMatch(/already/);
  for (let n = 2; n <= MOST_WAITING; n++)
    expect(await submitExtension(db, "ana", fields(n))).toBeUndefined();
  expect(await submitExtension(db, "ana", fields(9))).toMatch(/at a time/);
  expect(await submitExtension(db, "ben", fields())).toBeUndefined();
});

test("staff answer once, and the person sees what they said", async () => {
  const { db } = await world("ana");
  await submitExtension(db, "ana", fields());
  const [{ id }] = await waitingSubmissions(db);
  expect(await answerSubmission(db, id, false, " ")).toBe("Say why.");
  expect(await answerSubmission(db, id, false, "It never loads.")).toBeUndefined();
  expect(await answerSubmission(db, id, true, "")).toMatch(/already/);
  expect(await waitingSubmissions(db)).toEqual([]);
  expect(await submissionsOf(db, "ana")).toMatchObject([
    { status: "refused", answer: "It never loads." },
  ]);
});

test("someone can take back only what's theirs and still waits", async () => {
  const { db, run } = await world("ana", "ben");
  await submitExtension(db, "ana", fields());
  const [{ id }] = await waitingSubmissions(db);
  await withdrawSubmission(db, "ben", id);
  expect(await waitingSubmissions(db)).toHaveLength(1);
  await withdrawSubmission(db, "ana", id);
  expect(await submissionsOf(db, "ana")).toEqual([]);
  await submitExtension(db, "ana", fields());
  run("pragma foreign_keys = on");
  run("delete from user where id = 'ana'");
  expect(await waitingSubmissions(db)).toEqual([]);
});

test("an approved file has the account that submitted it, with its badge", async () => {
  const w = await world("ana", "ben");
  const { db } = w;
  const publishers = () => publishersOf(db, [fields().url, fields(2).url]);
  await submitExtension(db, "ana", fields());
  expect(await publishers()).toEqual({});
  const [{ id }] = await waitingSubmissions(db);
  await answerSubmission(db, id, true, "");
  expect(await publishers()).toEqual({
    [fields().url]: { username: "ana", name: null, badge: null },
  });
  w.run("update user set badge = 'verified' where id = 'ana'");
  expect((await publishers())[fields().url]?.badge).toBe("verified");
  // A name, only for an adult who shows it.
  const name = async () => (await publishers())[fields().url]?.name;
  w.run("update user set name = 'Ana Silva' where id = 'ana'");
  expect(await name()).toBeNull();
  w.run("update user set profile = '{\"named\":true}' where id = 'ana'");
  expect(await name()).toBe("Ana Silva");
  for (const group of ["teen", "child", null]) {
    w.age("ana", group);
    w.run("update user set profile = '{\"named\":true,\"shown\":true}' where id = 'ana'");
    expect(await name(), String(group)).toBeFalsy();
  }
  w.age("ana", "adult");
  w.run("update user set name = 'Sprocket Support' where id = 'ana'");
  expect(await name()).toBeNull();
  // A hidden profile and a banned account stay out of it.
  w.show("ana", false);
  expect(await publishers()).toEqual({});
  w.show("ana", true);
  w.ban("ana");
  expect(await publishers()).toEqual({});
});
