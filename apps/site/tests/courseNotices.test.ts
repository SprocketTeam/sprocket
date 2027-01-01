import { beforeEach, expect, test } from "vite-plus/test";
import { MailFull, type Mail } from "../src/lib/server/email.ts";
import { sendCourseNotices, setNotice, wantsNotice } from "../src/lib/server/courses.ts";
import { Browser, PASSWORD, Site } from "./account.ts";
import { createDb } from "void/db";
import { d1Of } from "./database.ts";

const SITE = "https://sprocket.test";
let site: Site;
let db: ReturnType<typeof createDb>;
let mails: Mail[];
const send = async (mail: Mail) => void mails.push(mail);

async function signUp(username: string, verified = true) {
  await new Browser(site).post("/sign-up/email", {
    name: "x",
    username,
    email: `${username}@example.com`,
    password: PASSWORD,
  });
  if (verified) site.sqlite.exec(`update user set email_verified = 1 where handle = '${username}'`);
  return site.sqlite.prepare("select id from user where handle = ?").get(username)!.id as string;
}

beforeEach(() => {
  site = new Site();
  db = createDb(d1Of(site.sqlite) as never);
  mails = [];
});

test("someone can ask, ask again, and stop", async () => {
  const ana = await signUp("ana");
  expect(await wantsNotice(db, ana)).toBe(false);
  await setNotice(db, ana, true);
  await setNotice(db, ana, true);
  expect(await wantsNotice(db, ana)).toBe(true);
  await setNotice(db, ana, false);
  expect(await wantsNotice(db, ana)).toBe(false);
  expect(await sendCourseNotices(db, send, SITE)).toBe(0);
});

test("everyone who asked gets one email, and only at an address that's theirs", async () => {
  for (const name of ["ana", "ben"]) await setNotice(db, await signUp(name), true);
  await setNotice(db, await signUp("cam", false), true);
  expect(await sendCourseNotices(db, send, SITE)).toBe(2);
  expect(mails.map((mail) => mail.to).sort()).toEqual(["ana@example.com", "ben@example.com"]);
  expect(mails[0]!.text).toContain("https://sprocket.test/academy");
  expect(await sendCourseNotices(db, send, SITE)).toBe(0);
});

test("whoever didn't fit today gets it the next day", async () => {
  for (const name of ["ana", "ben"]) await setNotice(db, await signUp(name), true);
  const full = async (mail: Mail) => {
    if (mails.length) throw new MailFull("Full.");
    await send(mail);
  };
  expect(await sendCourseNotices(db, full, SITE)).toBe(1);
  expect(await sendCourseNotices(db, send, SITE)).toBe(1);
  expect(new Set(mails.map((mail) => mail.to)).size).toBe(2);
});

test("deleting the account deletes the request", async () => {
  const ana = await signUp("ana");
  await setNotice(db, ana, true);
  site.sqlite.exec("pragma foreign_keys = on");
  site.sqlite.exec(`delete from user where id = '${ana}'`);
  expect(site.get("course_notice")).toEqual([]);
});
