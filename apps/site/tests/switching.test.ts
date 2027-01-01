import { beforeEach, describe, expect, it } from "vite-plus/test";
import { isAdding } from "../src/lib/account/addAccount.ts";
import { MOST_ACCOUNTS } from "../src/lib/server/switching.ts";
import { Browser, codeFor, ORIGIN, PASSWORD, Site } from "./account.ts";

const KEPT = "better-auth.accounts";

let site: Site;
let browser: Browser;
const ids: Record<string, string> = {};

/** The site's own server, which has no address for these. */
async function call(
  what: "signedInAccounts" | "switchAccount" | "leaveAccount",
  body?: object,
  from = browser,
) {
  const headers = new Headers({
    cookie: [...from.cookies].map(([k, v]) => `${k}=${v}`).join("; "),
  });
  const run = site.auth.api[what] as unknown as (options: object) => Promise<Response>;
  const response = await run({ headers, body, asResponse: true });
  for (const cookie of response.headers.getSetCookie()) {
    const [, name, value] = /^([^=]+)=([^;]*)/.exec(cookie)!;
    if (!value || /max-age=0/i.test(cookie)) from.cookies.delete(name!);
    else from.cookies.set(name!, value);
  }
  const json = (await response.json()) as {
    may: boolean;
    others: { username: string }[];
  };
  return { status: response.status, json };
}

const active = async (from = browser) => (await from.session())?.user.id;
const others = async (from = browser) =>
  (await call("signedInAccounts", undefined, from)).json.others.map((one) => one.username);
const switchTo = (who: string) => call("switchAccount", { userId: ids[who] });
const leave = (all = false) => call("leaveAccount", { all });
const let_ = (who: string, on = 1) =>
  site.sqlite.prepare("update user set switching = ? where id = ?").run(on, ids[who]!);
const sessions = (who: string) => site.get("session", `user_id = '${ids[who]}'`).length;
const ban = (who: string) =>
  site.sqlite
    .prepare(
      "insert into ban (id, user_id, username, kind, reason, created_at) values (?, ?, ?, 'account', 'x', 1)",
    )
    .run(`${ids[who]}.1`, ids[who]!, who);

beforeEach(async () => {
  site = new Site();
  for (const who of ["ana", "ben", "cat"]) {
    const own = new Browser(site);
    ids[who] = (await own.signUp(who)).id;
    await own.post("/sign-out");
  }
  let_("ana");
  browser = new Browser(site);
  await browser.signIn("ana");
});

describe("who may", () => {
  it("nobody has it until staff say so, and the account before is gone", async () => {
    let_("ana", 0);
    expect((await call("signedInAccounts")).json).toEqual({ may: false, others: [] });
    await browser.signIn("ben");
    expect(await active()).toBe(ids.ben);
    expect(browser.cookies.has(KEPT)).toBe(false);
    expect((await switchTo("ana")).status).toBe(403);
    expect(await active()).toBe(ids.ben);
  });

  it("staff, and people of an approved organization that has it", async () => {
    let_("ana", 0);
    const may = async () => (await call("signedInAccounts")).json.may;
    site.sqlite.exec(
      `insert into organization (id, name, slug, status, switching, created_at) values ('o', 'O', 'o', 'pending', 1, 1);
       insert into member (id, organization_id, user_id, role, created_at) values ('m', 'o', '${ids.ana}', 'member', 1);`,
    );
    expect(await may()).toBe(false);
    site.sqlite.exec("update organization set status = 'approved'");
    expect(await may()).toBe(true);
    site.sqlite.exec("update organization set switching = 0");
    expect(await may()).toBe(false);
    site.sqlite.exec(
      `insert into member (id, organization_id, user_id, role, created_at) values ('s', 'sprocket-team', '${ids.ana}', 'instructor', 1);
       insert into staff_member (user_id, member_id, created_at) values ('${ids.ana}', 's', 1);`,
    );
    expect(await may()).toBe(true);
    ban("ana");
    expect(await may()).toBe(false);
  });

  it("asks again each time, so taking it away ends it", async () => {
    await browser.signIn("ben");
    let_("ana", 0);
    expect(await others()).toEqual([]);
    expect((await switchTo("ana")).status).toBe(403);
    await leave();
    expect(await active()).toBeUndefined();
    expect([sessions("ana"), sessions("ben")]).toEqual([0, 0]);
  });
});

describe("several accounts", () => {
  it("switches there and back, and never gives a token to the page", async () => {
    await browser.signIn("ben");
    await browser.signIn("cat");
    expect([await active(), await others()]).toEqual([ids.cat, ["ben", "ana"]]);
    const { json } = await call("signedInAccounts");
    expect(Object.keys(json.others[0]).sort()).toEqual(["id", "image", "name", "username"]);
    await switchTo("ana");
    expect([await active(), await others()]).toEqual([ids.ana, ["cat", "ben"]]);
    await switchTo("ben");
    expect([await active(), await others()]).toEqual([ids.ben, ["ana", "cat"]]);
    ids.nobody = "nobody";
    expect((await switchTo("nobody")).status).toBe(404);
  });

  it("has one session for each account, also after signing in to one again", async () => {
    await browser.signIn("ben");
    await browser.signIn("ana");
    expect([await active(), await others()]).toEqual([ids.ana, ["ben"]]);
    expect([sessions("ana"), sessions("ben")]).toEqual([1, 1]);
  });

  it("keeps at most five", async () => {
    await browser.signIn("ben");
    await browser.signIn("cat");
    for (let n = 3; n <= MOST_ACCOUNTS; n++) {
      const own = new Browser(site);
      ids.more = (await own.signUp(`more${n}`)).id;
      let_("more");
      await browser.signIn(`more${n}`);
    }
    expect(await others()).toHaveLength(MOST_ACCOUNTS - 1);
  });

  it("can't be made up", async () => {
    await browser.signIn("ben");
    const token = site.get("session", `user_id = '${ids.ana}'`)[0]!.token as string;
    const thief = new Browser(site);
    await thief.signIn("cat");
    thief.cookies.set(KEPT, `${token}.${"a".repeat(43)}=`);
    expect(await others(thief)).toEqual([]);
  });

  it("has no address on the web", async () => {
    await browser.signIn("ben");
    for (const path of ["/switch-account", "/switchAccount", "/signed-in-accounts"])
      expect((await browser.post(path, { userId: ids.ana })).status).toBe(404);
  });
});

describe("signing out", () => {
  it("leaves the active one and goes on with the one before", async () => {
    await browser.signIn("ben");
    await browser.signIn("cat");
    await leave();
    expect([await active(), await others()]).toEqual([ids.ben, ["ana"]]);
    expect(sessions("cat")).toBe(0);
    await leave();
    await leave();
    expect(await active()).toBeUndefined();
    expect(browser.cookies.size).toBe(0);
  });

  it("goes on with one account when the one who left was the only one who could have more", async () => {
    await browser.signIn("ben");
    await browser.signIn("cat");
    await switchTo("ana");
    await leave();
    expect([await active(), await others()]).toEqual([ids.cat, []]);
    expect(sessions("ben")).toBe(0);
  });

  it("leaves all of them", async () => {
    await browser.signIn("ben");
    await leave(true);
    expect(await active()).toBeUndefined();
    expect([sessions("ana"), sessions("ben")]).toEqual([0, 0]);
    await browser.signIn("ana");
    await browser.signIn("ben");
    await browser.post("/sign-out");
    expect([sessions("ana"), sessions("ben"), browser.cookies.size]).toEqual([0, 0, 0]);
  });

  it("works for someone with one account, like before", async () => {
    let_("ana", 0);
    await leave();
    expect([await active(), sessions("ana")]).toEqual([undefined, 0]);
  });
});

describe("what each account keeps", () => {
  it("skips a banned one when another signs out", async () => {
    await browser.signIn("cat");
    await browser.signIn("ben");
    ban("cat");
    await leave();
    expect(await active()).toBe(ids.ana);
  });

  it("an ended session is gone from the others", async () => {
    await browser.signIn("ben");
    site.sqlite.exec(`delete from session where user_id = '${ids.ana}'`);
    let_("ben");
    expect(await others()).toEqual([]);
    expect((await switchTo("ana")).status).toBe(404);
  });

  it("two-factor authentication still asks for the code, and the first account waits", async () => {
    const own = new Browser(site);
    await own.signIn("ben");
    const { json } = await own.post("/two-factor/enable", { password: PASSWORD });
    await own.post("/two-factor/verify-totp", { code: codeFor(json.totpURI) });
    const answer = await browser.signIn("ben");
    expect(answer.json.twoFactorRedirect).toBe(true);
    expect(await active()).toBeUndefined();
    expect(await others()).toEqual(["ana"]);
    expect((await switchTo("ben")).status).toBe(404);
    await browser.post("/two-factor/verify-totp", { code: codeFor(json.totpURI) });
    expect([await active(), await others()]).toEqual([ids.ben, ["ana"]]);
  });

  it("the desktop app's session is its own", async () => {
    await browser.signIn("ben");
    const token = site.get("session", `user_id = '${ids.ben}'`)[0]!.token as string;
    const app = await site.auth.handler(
      new Request(`${ORIGIN}/api/auth/sign-out`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: "{}",
      }),
    );
    expect(app.status).toBe(200);
    expect([sessions("ana"), sessions("ben")]).toEqual([1, 0]);
  });
});

it("adding ends with a new session, whoever it is", () => {
  expect(isAdding("5", new Date(5))).toBe(true);
  for (const add of [null, "", "6", "x"]) expect(isAdding(add, new Date(5))).toBe(false);
});
