import { beforeEach, describe, expect, it } from "vite-plus/test";
import { MOST_CHILDREN, NOTICE_VERSION, parentEmail } from "../src/lib/server/childAccounts.ts";
import type { AgeAnswer } from "../src/lib/server/age.ts";
import { Browser, PASSWORD, Site } from "./account.ts";

const thisYear = new Date().getUTCFullYear();
const BORN = { year: thisYear - 9, month: 1 };
const NEW_PASSWORD = "a much better one";
let site: Site;
let parent: Browser;

const run = (sql: string) => site.sqlite.exec(sql);
const verify = (who: string) =>
  run(`update user set email_verified = 1 where email = '${who}@example.com'`);

async function account(who: string, age: AgeAnswer = { verdict: "adult" }, verified = true) {
  site.age = age;
  const browser = new Browser(site);
  await browser.signUp(who);
  if (verified) verify(who);
  return browser;
}

const add = (username = "comet", change: object = {}, browser = parent) =>
  browser.post("/children/add", {
    username,
    password: PASSWORD,
    ...BORN,
    isParent: true,
    ...change,
  });
const list = (browser = parent) => browser.fetch("/children/list");
const get = (id: string, browser = parent) => browser.fetch(`/children/get?id=${id}`);
const signInChild = async (username = "comet", password = PASSWORD) => {
  const kid = new Browser(site);
  const { status } = await kid.post("/child/sign-in", { username, password });
  return { kid, status };
};
const child = () => site.get("user", "handle = 'comet'")[0] as Record<string, unknown>;

/** Everything a parent can call about one child. */
const attempts = (id: string, browser: Browser) => [
  get(id, browser),
  browser.post("/children/password", { id, password: NEW_PASSWORD }),
  browser.post("/children/sign-out", { id }),
  browser.post("/children/delete", { id }),
];
async function refusedAll(id: string, browser: Browser, status: number) {
  for (const attempt of attempts(id, browser)) expect((await attempt).status).toBe(status);
  expect(site.get("user", `id = '${id}'`)).toHaveLength(1);
  expect(site.forgotten).toEqual([]);
  expect((await signInChild()).status).toBe(200);
}

beforeEach(async () => {
  site = new Site();
  parent = await account("parent");
});

describe("adding a child", () => {
  it("makes a child's account, records the consent, and sends the second email", async () => {
    const { status, json } = await add();
    expect(status).toBe(200);
    expect(json).toEqual({ id: child().id });
    expect(child()).toMatchObject({ name: "", age_group: "child" });
    expect(child().email).toMatch(/@child\.invalid$/);
    expect(site.get("guardian")).toMatchObject([
      { user_id: child().id, email: "parent@example.com", notice_version: NOTICE_VERSION },
    ]);
    expect((site.get("guardian")[0] as { agreed_at: number }).agreed_at).toBeGreaterThan(0);
    expect(site.get("child_request")).toEqual([]);
    expect(site.mail).toHaveLength(1);
    expect(site.mail[0]).toMatchObject({ kind: "child", to: "parent@example.com" });
    const token = /\/parents#([\w-]{43})/.exec(site.mail[0]!.text)![1];
    expect((await new Browser(site).post("/child/parent", { token })).json).toMatchObject({
      kind: "account",
      username: "comet",
    });
    expect((await signInChild()).status).toBe(200);
    expect((await parent.session())?.user.id).not.toBe(child().id);
  });

  it("refuses anyone who is 13 or older, and dates that aren't real", async () => {
    const today = new Date();
    const month = today.getUTCMonth() + 1;
    // The birth month itself counts as not yet passed.
    expect((await add("comet", { year: thisYear - 13, month })).status).toBe(200);
    for (const born of [
      { year: thisYear - 14, month },
      { year: thisYear - 40, month: 1 },
      { year: thisYear + 1, month: 1 },
      { year: thisYear - 9, month: 13 },
    ])
      expect((await add("rocket", born)).status, JSON.stringify(born)).toBe(400);
    expect(site.get("guardian")).toHaveLength(1);
  });

  it("needs the checkbox, a good username, and a good password", async () => {
    expect((await add("comet", { isParent: false })).status).toBe(400);
    expect((await add("comet", { password: "short" })).status).toBe(400);
    expect((await add("comet", { password: "comet12345" })).status).toBe(400);
    expect((await add("big_fuck")).status).toBe(400);
    expect((await add("parent")).status).toBe(400);
    expect(site.get("guardian")).toEqual([]);
    expect(site.mail).toEqual([]);
  });

  it("is off while accounts for children are closed, and what's there keeps working", async () => {
    await add();
    site.childrenOpen = false;
    expect((await add("rocket")).status).toBe(403);
    expect((await list()).json).toMatchObject({ open: false, children: [{ username: "comet" }] });
    expect((await get(child().id as string)).status).toBe(200);
  });

  it("keeps nothing when the email can't be sent, and can be tried again", async () => {
    site.mailFails = true;
    for (let i = 0; i < 6; i++) expect((await add()).status).toBe(400);
    expect(site.get("guardian")).toEqual([]);
    expect(site.get("child_request")).toEqual([]);
    expect(site.get("user")).toHaveLength(1);
    site.mailFails = false;
    expect((await add()).status).toBe(200);
  });

  it("says when Sprocket is full, here and in the parent's answer", async () => {
    site.age = { verdict: "under", adultFrom: "2999-01" };
    await new Browser(site).post("/child/request", {
      username: "rocket",
      password: PASSWORD,
      email: "parent@example.com",
    });
    const token = /\/parents#([\w-]{43})/.exec(site.mail[0]!.text)![1];
    site.accountLimit = 1;
    const answer = () => parent.post("/child/answer", { token, allow: true });
    for (const reply of [await add(), await answer()]) {
      expect(reply.status).toBe(403);
      expect(reply.json.message).toBe("Sprocket is full right now. Try again later.");
    }
    expect(site.get("guardian")).toEqual([]);
    // The parent can still answer when there's room.
    expect(site.get("child_request")).toHaveLength(1);
    site.accountLimit = 1000;
    expect((await answer()).status).toBe(200);
  });

  it("stops at five a day, and at ten in all", async () => {
    for (let i = 0; i < 5; i++) expect((await add(`comet_${i}`)).status).toBe(200);
    expect((await add("comet_5")).status).toBe(403);
    const again = () => run("delete from verification");
    again();
    for (let i = 5; i < MOST_CHILDREN; i++) {
      if (i === 9) again();
      expect((await add(`comet_${i}`)).status).toBe(200);
    }
    again();
    expect((await add("one_more")).status).toBe(403);
    expect(site.get("guardian")).toHaveLength(MOST_CHILDREN);
    expect(site.get("child_request")).toEqual([]);
    // Ten accounts take a while on a busy computer.
  }, 30_000);
});

describe("a parent", () => {
  let id: string;
  beforeEach(async () => {
    await add();
    id = child().id as string;
  });

  it("sees their children, and never a session's token or their placeholder email", async () => {
    expect((await list()).json.children).toMatchObject([{ id, username: "comet", lastUsed: null }]);
    await signInChild();
    const session = site.get("session", `user_id = '${id}'`)[0] as { id: string; token: string };
    const one = await get(id);
    expect(one.json).toMatchObject({
      id,
      username: "comet",
      teenFrom: `${BORN.year + 13}-02`,
      sessions: [{ id: session.id }],
    });
    const all = await list();
    expect(all.json.children[0].lastUsed).toEqual(expect.any(String));
    for (const reply of [one, all]) {
      expect(JSON.stringify(reply.json)).not.toContain(session.token);
      expect(JSON.stringify(reply.json)).not.toContain("child.invalid");
    }
    run("update session set expires_at = 1 where user_id != ''");
    parent = new Browser(site);
    await parent.signIn("parent");
    expect((await get(id)).json.sessions).toEqual([]);
  });

  it("sees one they allowed by email, whatever the capitals", async () => {
    site.age = { verdict: "under", adultFrom: "2999-01" };
    await new Browser(site).post("/child/request", {
      username: "rocket",
      password: PASSWORD,
      email: "Parent@Example.com",
    });
    expect((await list()).json.children).toHaveLength(1);
    const token = /\/parents#([\w-]{43})/.exec(site.mail.at(-1)!.text)![1];
    await new Browser(site).post("/child/answer", { token, allow: true });
    expect((await list()).json.children.map((c: { username: string }) => c.username)).toEqual([
      "comet",
      "rocket",
    ]);
  });

  it("sets a password, signs them out, and deletes the account with the studio's data", async () => {
    const { kid } = await signInChild();
    expect((await parent.post("/children/password", { id, password: "short" })).status).toBe(400);
    expect((await parent.post("/children/password", { id, password: NEW_PASSWORD })).status).toBe(
      200,
    );
    expect(await kid.session()).toBeNull();
    expect((await signInChild()).status).toBe(400);
    const again = await signInChild("comet", NEW_PASSWORD);
    expect(again.status).toBe(200);
    expect((await parent.post("/children/sign-out", { id })).status).toBe(200);
    expect(await again.kid.session()).toBeNull();

    expect((await parent.post("/children/delete", { id })).status).toBe(200);
    expect(site.forgotten).toHaveLength(1);
    expect(site.get("user")).toHaveLength(1);
    expect(site.get("guardian")).toEqual([]);
    expect((await list()).json.children).toEqual([]);
    expect((await get(id)).status).toBe(404);
    expect(await parent.session()).not.toBeNull();
  });

  it("signs in again before a password or deleting, once the session is a day old", async () => {
    run(`update session set created_at = ${Date.now() - 25 * 60 * 60 * 1000}`);
    for (const [path, body] of [
      ["/children/password", { id, password: NEW_PASSWORD }],
      ["/children/delete", { id }],
    ] as const) {
      const reply = await parent.post(path, body);
      expect(reply.status, path).toBe(403);
      expect(reply.json.code).toBe("SESSION_NOT_FRESH");
    }
    expect((await get(id)).status).toBe(200);
    expect((await parent.post("/children/sign-out", { id })).status).toBe(200);
  });

  it("only changes things with a POST", async () => {
    for (const path of ["add", "password", "sign-out", "delete"])
      expect((await parent.fetch(`/children/${path}?id=${id}`)).status, path).toBe(404);
    expect(site.get("user")).toHaveLength(2);
  });

  it("stops seeing the account at 13, when it becomes a teen's", async () => {
    const { kid } = await signInChild();
    run("update user set adult_from = '2031-01' where handle = 'comet'");
    // Being old enough isn't enough: they switch when they add an email.
    expect((await get(id)).status).toBe(200);
    const mine = { email: "comet@example.com", password: PASSWORD };
    expect((await kid.post("/child/teen-account", mine)).status).toBe(200);
    expect((await list()).json.children).toEqual([]);
    for (const attempt of attempts(id, parent)) expect((await attempt).status).toBe(404);
    expect(await kid.session()).not.toBeNull();
  });
});

describe("everyone else", () => {
  let id: string;
  beforeEach(async () => {
    await add();
    id = child().id as string;
  });

  it("signed out", async () => {
    const nobody = new Browser(site);
    expect((await list(nobody)).status).toBe(401);
    expect((await add("rocket", {}, nobody)).status).toBe(401);
    await refusedAll(id, nobody, 401);
  });

  it("another parent, and an id that doesn't exist looks the same", async () => {
    const other = await account("other");
    expect((await add("rocket", {}, other)).status).toBe(200);
    expect((await list(other)).json.children).toMatchObject([{ username: "rocket" }]);
    await refusedAll(id, other, 404);
    expect((await get(id, other)).json).toEqual((await get("nobody", other)).json);
  });

  it("the child, a brother or sister, and any other child", async () => {
    await add("rocket");
    for (const name of ["comet", "rocket"]) {
      const { kid } = await signInChild(name);
      expect((await list(kid)).status).toBe(403);
      expect((await add("another", {}, kid)).status).toBe(403);
      await refusedAll(id, kid, 403);
    }
  });

  it("the same email before it's verified", async () => {
    run("update user set email_verified = 0 where handle = 'parent'");
    expect((await list()).json).toEqual({ state: "verify", open: false, children: [] });
    expect((await add("rocket")).status).toBe(403);
    await refusedAll(id, parent, 404);
    verify("parent");
    expect((await list()).json.children).toHaveLength(1);
  });

  it("a teen, and an account that never gave its age, with the parent's email", async () => {
    for (const group of ["'teen'", "null"]) {
      run(`update user set age_group = ${group} where handle = 'parent'`);
      expect((await list()).json).toEqual({ state: "refused", open: false, children: [] });
      expect((await add("rocket")).status).toBe(403);
      await refusedAll(id, parent, 404);
    }
  });

  it("a parent who changed to another email", async () => {
    run("update user set email = 'new@example.com' where handle = 'parent'");
    expect((await list()).json.children).toEqual([]);
    await refusedAll(id, parent, 404);
  });

  it("an adult's account that a guardian row points to by mistake", async () => {
    await account("grown_up");
    const [adult] = site.get("user", "handle = 'grown_up'") as { id: string }[];
    run(`update guardian set user_id = '${adult!.id}'`);
    expect((await list()).json.children).toEqual([]);
    for (const attempt of attempts(adult!.id, parent)) expect((await attempt).status).toBe(404);
    expect(site.get("user", "handle = 'grown_up'")).toHaveLength(1);
  });
});

it("only a verified adult has a parent's email", () => {
  const user = { email: "Parent@Example.com", emailVerified: true, ageGroup: "adult" };
  expect(parentEmail(user)).toBe("parent@example.com");
  for (const change of [
    { emailVerified: false },
    { ageGroup: "teen" },
    { ageGroup: "child" },
    { ageGroup: null },
  ])
    expect(parentEmail({ ...user, ...change })).toBeNull();
});
