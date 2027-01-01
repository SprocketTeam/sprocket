import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { siteCleanup } from "../src/lib/server/cleanup.ts";
import type { Mail } from "../src/lib/server/email.ts";
import { JOIN_NOTICE } from "../src/lib/organizations/managed.ts";
import { joinOrganization } from "../src/lib/server/managed.ts";
import {
  answerRequest,
  askParent,
  ASKS_A_DAY,
  endLinksOf,
  MAILS_A_DAY,
  openRequest,
  parentLinkData,
  parentOf,
  refuseByToken,
  removeParent,
  removeTeen,
  REQUEST_DAYS,
  seesTeens,
  teenOf,
  teensFor,
} from "../src/lib/server/parentLinks.ts";
import { DAY, school } from "./school.ts";
import { NOW, world, type World } from "./people.ts";
import { Browser, Site } from "./account.ts";

let w: World;
let mail: Mail[];

const ask = (who = "sam", to = "mom@example.com", now = NOW) =>
  askParent(
    w.db,
    who,
    to,
    { send: async (sent) => void mail.push(sent), site: "https://site.test" },
    now,
  );
const token = () => /\/see-lessons#([\w-]{43})/.exec(mail.at(-1)!.text)![1]!;
const row = () => w.all("select * from parent_link")[0];
const id = () => row()!.id as string;
const allow = (who = "mom", now = NOW) => answerRequest(w.db, who, id(), true, now);
const link = async () => {
  await ask();
  await allow();
  return id();
};
const refused = (promise: Promise<unknown>, status: number) =>
  expect(promise).rejects.toMatchObject({ name: "PageError", status });
const manage = (who: string) =>
  w.run(
    "insert into managed_account (user_id, organization_name, origin, created_at) values (?, 'x', 'personal', 1)",
    who,
  );

beforeEach(async () => {
  w = await world("sam", "kim", "mom", "dad", "stranger");
  for (const teen of ["sam", "kim"]) {
    w.age(teen, "teen");
    w.run("update user set adult_from = '2029-05' where id = ?", teen);
  }
  mail = [];
});

describe("who sees a teen's lessons", () => {
  it("only the parent who accepted", async () => {
    await ask();
    const asked = id();
    for (const who of ["mom", "dad", "stranger", "sam", "kim"])
      await refused(teenOf(w.db, who, asked, NOW), 404);
    await allow();
    expect(await teenOf(w.db, "mom", asked, NOW)).toMatchObject({ userId: "sam", username: "sam" });
    for (const who of ["dad", "stranger", "sam", "kim"]) {
      await refused(teenOf(w.db, who, asked, NOW), 404);
      expect((await teensFor(w.db, who, NOW)).teens).toEqual([]);
    }
    // By the link's id, never by the teen's.
    await refused(teenOf(w.db, "mom", "sam", NOW), 404);
    expect(await teensFor(w.db, "mom", NOW)).toEqual({
      requests: [],
      teens: [{ id: asked, username: "sam", since: new Date(NOW).toISOString() }],
    });
  });

  const ends: Record<string, () => unknown> = {
    "the teen stops it": () => removeParent(w.db, "sam"),
    "the parent stops it": async () => removeTeen(w.db, "mom", id()),
    "the teen gets a full account": () => w.age("sam", "adult"),
    "the teen's age is gone": () => w.age("sam", null),
    "an organization manages the teen": () => manage("sam"),
    "an organization manages the parent": () => manage("mom"),
    "the teen is banned": () => w.ban("sam"),
    "the parent is banned": () => w.ban("mom"),
    "the teen's account is deleted": () => w.run("delete from user where id = 'sam'"),
    "the parent's account is deleted": () => w.run("delete from user where id = 'mom'"),
    "the parent isn't an adult": () => w.age("mom", "teen"),
  };
  for (const [name, end] of Object.entries(ends))
    it(`nobody after ${name}`, async () => {
      const was = await link();
      await end();
      await refused(teenOf(w.db, "mom", was, NOW), 404);
      expect(await teensFor(w.db, "mom", NOW)).toEqual({ requests: [], teens: [] });
      expect(await seesTeens(w.db, "mom", NOW)).toBe(false);
      expect((await parentOf(w.db, "sam", NOW))?.link ?? null).toBeNull();
      expect((await parentLinkData(w.db, "mom", NOW)).teensWhoseLessonsYouSee).toEqual([]);
      await siteCleanup(w.db, NOW).parentLinks!();
      expect(row()).toBeUndefined();
    });

  it("nobody from the month the teen turns 18, before the daily job runs", async () => {
    const was = await link();
    await teenOf(w.db, "mom", was, Date.UTC(2029, 3, 30));
    await refused(teenOf(w.db, "mom", was, Date.UTC(2029, 4, 1)), 404);
    expect(await parentOf(w.db, "sam", Date.UTC(2029, 4, 1))).toBeNull();
  });

  it("still the parent after a week without sharing", async () => {
    const was = await link();
    w.ban("sam", "sharing", NOW + DAY);
    expect(await teenOf(w.db, "mom", was, NOW)).toMatchObject({ userId: "sam" });
  });

  it("a stranger can't end someone's link", async () => {
    const was = await link();
    await removeTeen(w.db, "stranger", was);
    await removeParent(w.db, "mom");
    expect(await teenOf(w.db, "mom", was, NOW)).toMatchObject({ userId: "sam" });
  });

  it("nobody after a real ban, even when it's lifted, or after joining an organization", async () => {
    const site = new Site();
    const staff = new Browser(site);
    await staff.signUp("staffer");
    const { id: mom } = await new Browser(site).signUp("mom");
    site.age = { verdict: "teen", adultFrom: "2999-01" };
    const { id: sam } = await new Browser(site).signUp("sam");
    site.sqlite.exec("update user set email_verified = 1");
    await askParent(site.db, sam, "mom@example.com", { send: async () => {}, site: "x" });
    const [request] = (await teensFor(site.db, mom)).requests;
    await answerRequest(site.db, mom, request!.id, true);
    await site.auth.api.giveBan({
      headers: new Headers({
        cookie: [...staff.cookies].map(([k, v]) => `${k}=${v}`).join("; "),
      }),
      body: { userId: sam, kind: "account", reason: "x" },
    });
    expect(site.get("parent_link")).toEqual([]);

    await link();
    school(w);
    w.run(
      "insert into invitation (id, organization_id, email, role, status, expires_at, inviter_id, created_at) values ('i', 'school', 'sam@example.com', 'member', 'pending', ?, 'dad', 1)",
      NOW + DAY,
    );
    await joinOrganization(
      w.db,
      "sam",
      "i",
      { agreed: JOIN_NOTICE, age: undefined, pause: async () => true },
      NOW,
    );
    expect(row()).toBeUndefined();
  });
});

describe("accepting", () => {
  it("only a verified adult with that address", async () => {
    await ask();
    const open = async (who: string) => {
      expect((await teensFor(w.db, who, NOW)).requests).toEqual([]);
      await refused(allow(who), 404);
    };
    await open("dad");
    await open("sam");
    w.run("update user set email_verified = 0 where id = 'mom'");
    await open("mom");
    w.run("update user set email_verified = 1 where id = 'mom'");
    for (const group of ["teen", "child", null]) {
      w.age("mom", group);
      await open("mom");
    }
    w.age("mom", "adult");
    manage("mom");
    await open("mom");
    w.run("delete from managed_account");
    expect((await teensFor(w.db, "mom", NOW)).requests).toEqual([{ id: id(), username: "sam" }]);
    await allow();
    await refused(allow(), 404);
  });

  it("never the teen's own address, whatever its spelling", async () => {
    w.run("update user set email = 'sam@gmail.com' where id = 'sam'");
    for (const own of ["sam@gmail.com", " SAM@gmail.com ", "s.a.m+mom@googlemail.com"])
      await refused(ask("sam", own), 400);
    expect(mail).toEqual([]);
    await ask("sam", "mom@example.com");
    w.run("update user set email = 'mom+me@example.com' where id = 'sam'");
    await refused(allow(), 403);
  });

  it("not a request that ended, was canceled, or was replaced", async () => {
    await ask();
    const [first, old] = [id(), token()];
    await refused(allow("mom", NOW + REQUEST_DAYS * DAY), 404);
    await refused(openRequest(w.db, old, null, NOW + REQUEST_DAYS * DAY), 404);
    await ask("sam", "dad@example.com");
    expect(w.all("select id from parent_link")).toHaveLength(1);
    await refused(answerRequest(w.db, "mom", first, true, NOW), 404);
    await refused(openRequest(w.db, old, null, NOW), 404);
    await removeParent(w.db, "sam");
    await refused(openRequest(w.db, token(), null, NOW), 404);
  });
});

describe("asking", () => {
  it("emails a link, and keeps only its hash", async () => {
    await ask("sam", " Mom@Example.com ");
    expect(mail).toMatchObject([{ kind: "child", to: "mom@example.com" }]);
    expect(mail[0]!.text).toContain('"sam"');
    expect(mail[0]!.text).toContain("If you ignore this email, nothing happens.");
    expect(JSON.stringify(row())).not.toContain(token());
    expect(await openRequest(w.db, token(), null, NOW)).toEqual({ username: "sam", problem: null });
    const viewer = (email: string, ageGroup: string | null) =>
      openRequest(w.db, token(), { id: "mom", email, ageGroup, emailVerified: true }, NOW).then(
        (found) => found.problem,
      );
    expect(await viewer("mom@example.com", "adult")).toBeNull();
    expect(await viewer("mom@example.com", null)).toBe("age");
    expect(await viewer("dad@example.com", "adult")).toBe("email");
    manage("mom");
    expect(await viewer("mom@example.com", "adult")).toBe("managed");
    await refused(openRequest(w.db, "x", null, NOW), 404);
    expect(await parentOf(w.db, "sam", NOW)).toEqual({
      link: { email: "mom@example.com", parent: null },
    });
  });

  it("says the same for an address with an account, without one, or with a teen's", async () => {
    const answers = [];
    for (const to of ["mom@example.com", "nobody@example.com", "kim@example.com"]) {
      answers.push([await ask("sam", to), await parentOf(w.db, "sam", NOW)]);
    }
    expect(answers.map(([, seen]) => JSON.stringify(seen).replace(/\w+@/, "@"))).toEqual(
      Array(3).fill('{"link":{"email":"@example.com","parent":null}}'),
    );
    expect(mail).toHaveLength(3);
  });

  it("is only for a verified teen that no organization manages, one parent at a time", async () => {
    for (const group of ["adult", "child", null]) {
      w.age("sam", group);
      await refused(ask(), 403);
      expect(await parentOf(w.db, "sam", NOW)).toBeNull();
    }
    w.age("sam", "teen");
    manage("sam");
    await refused(ask(), 403);
    expect(await parentOf(w.db, "sam", NOW)).toBeNull();
    w.run("delete from managed_account");
    w.run("update user set email_verified = 0 where id = 'sam'");
    await refused(ask(), 403);
    w.run("update user set email_verified = 1 where id = 'sam'");
    await refused(ask("sam", "nope"), 400);
    expect(mail).toEqual([]);
    await link();
    await refused(ask("sam", "dad@example.com"), 409);
    expect(await parentOf(w.db, "sam", NOW)).toMatchObject({
      link: { email: "mom@example.com", parent: { username: "mom" } },
    });
  });

  it("stops after a few in a day, for the teen, the address, and everyone", async () => {
    for (let i = 0; i < ASKS_A_DAY; i++) await ask("sam", `p${i}@example.com`);
    await refused(ask("sam", "p9@example.com"), 429);
    await ask("sam", "p9@example.com", NOW + DAY);
    w.run("delete from ai_day");
    for (let i = 0; i < ASKS_A_DAY; i++) await ask(i % 2 ? "sam" : "kim");
    await refused(ask("sam"), 429);
    w.run("delete from ai_day");
    w.run("insert into ai_day values (?, ?)", "2026-12-24:parent-link:all", MAILS_A_DAY);
    await refused(ask("sam", "new@example.com"), 429);
  });

  it("isn't sent again after a no, and keeps no address", async () => {
    await ask();
    await refuseByToken(w.db, token(), NOW);
    expect(row()).toBeUndefined();
    expect(JSON.stringify(w.all("select * from verification"))).not.toContain("mom@");
    await refused(ask("kim"), 403);
    await ask("kim", "dad@example.com");
    await answerRequest(w.db, "dad", id(), false, NOW);
    expect(row()).toBeUndefined();
    await ask("kim", "mom@example.com", NOW + 31 * DAY);
  });

  it("keeps nothing when the email can't be sent", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const send = async () => {
      throw new Error("No mail today.");
    };
    await refused(askParent(w.db, "sam", "mom@example.com", { send, site: "x" }, NOW), 503);
    expect(row()).toBeUndefined();
  });
});

it("the daily job deletes requests after 7 days, and leaves the rest", async () => {
  await link();
  await ask("kim", "dad@example.com");
  const job = (now: number) => siteCleanup(w.db, now).parentLinks!();
  expect(await job(NOW + REQUEST_DAYS * DAY - 1)).toBe(0);
  expect(await job(NOW + REQUEST_DAYS * DAY)).toBe(1);
  expect(w.all("select user_id from parent_link")).toEqual([{ user_id: "sam" }]);
});

it("both people's downloads have it, and it ends for either one", async () => {
  await link();
  const at = new Date(NOW).toISOString();
  expect(await parentLinkData(w.db, "sam", NOW)).toEqual({
    parentWhoSeesYourLessons: {
      email: "mom@example.com",
      username: "mom",
      asked: at,
      accepted: at,
    },
    teensWhoseLessonsYouSee: [],
  });
  expect(await parentLinkData(w.db, "mom", NOW)).toEqual({
    parentWhoSeesYourLessons: undefined,
    teensWhoseLessonsYouSee: [{ username: "sam", accepted: at }],
  });
  expect(await parentLinkData(w.db, "dad", NOW)).toEqual({
    parentWhoSeesYourLessons: undefined,
    teensWhoseLessonsYouSee: [],
  });
  await endLinksOf(w.db, "mom");
  expect(row()).toBeUndefined();
});
