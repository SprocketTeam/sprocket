import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { answerAge, endMembership, managedOf } from "../src/lib/server/managed.ts";
import { activeBan, PARENT_EMAIL_REASON } from "../src/lib/server/bans.ts";
import { childByUsername, suspendedMail } from "../src/lib/server/parentEmail.ts";
import { mustBeIn } from "../src/lib/server/orgAccess.ts";
import { Browser, PASSWORD, Site } from "./account.ts";

// Someone under 13 whose time in an organization ended: only a parent can let them keep the account.

const site = vi.hoisted(() => ({ now: null as { db: unknown } | null }));
vi.mock("void/db", async (original) => {
  const real = await original<typeof import("void/db")>();
  return Object.defineProperty({ ...real }, "db", { get: () => site.now!.db });
});

let s: Site;
let kid: Browser;
let parent: Browser;
let id: string;
const year = new Date().getUTCFullYear();
const NEXT = "kept-by-parent-1";

beforeEach(async () => {
  s = new Site();
  site.now = s;
  kid = new Browser(s);
  parent = new Browser(s);
  id = (await kid.signUp("comet")).id;
  s.sqlite.exec(`
    insert into organization (id, name, slug, status, created_at) values ('org', 'School', 'school', 'approved', 1);
    insert into org_domain values ('org', 'school.edu', 't', 1);
    insert into member values ('m', 'org', '${id}', 'member', 1);
    insert into managed_account (user_id, organization_id, organization_name, origin, created_at)
      values ('${id}', 'org', 'School', 'organization', 1);
    update user set age_group = null, email = 'comet@school.edu', email_verified = 1 where id = '${id}';
  `);
});

/** Their time ends, and they sign in again and say they're under 13. */
async function leave(born = year - 10) {
  await endMembership(s.db, { ...(await mustBeIn(s.db, "org", id)).org }, [id]);
  expect(await kid.session()).toBeNull();
  await kid.post("/sign-in/email", { email: "comet@school.edu", password: PASSWORD });
  if (born) await answerAge(s.db, id, { year: born, month: 1 });
}
const ask = (email = "mum@home.test", more = {}) =>
  kid.post("/child/keep-account", { email, password: NEXT, isParents: true, ...more });
const secret = () => /#([\w-]{43})/.exec(s.mail.at(-1)!.text)![1]!;
const answer = (allow = true) => parent.post("/child/answer", { token: secret(), allow });
const row = () => s.get("user", `id = '${id}'`)[0] as Record<string, unknown>;

describe("asking a parent", () => {
  it("makes it a child's account with the parent as its guardian, and everything stays", async () => {
    await leave();
    expect((await ask()).status).toBe(200);
    expect(s.mail.at(-1)).toMatchObject({ to: "mum@home.test", kind: "child" });
    // Nothing changes with the email alone, or by opening its link.
    const opened = await parent.post("/child/parent", { token: secret() });
    expect(opened.json).toEqual({ kind: "request", username: "comet", organization: "School" });
    expect(row().age_group).toBeNull();
    expect((await answer()).status).toBe(200);
    expect(row()).toMatchObject({ id, age_group: "child", handle: "comet", name: "" });
    expect(String(row().email)).toMatch(/@child\.invalid$/);
    expect(s.get("guardian")).toMatchObject([
      { user_id: id, email: "mum@home.test", notice_version: "2026-12-24 organization" },
    ]);
    expect(s.mail.at(-1)!.subject).toBe('You allowed the Sprocket account "comet"');
    expect((await managedOf(s.db, id))!.personalAt).not.toBeNull();
    // The old way in is gone, and the child's own works.
    expect(await kid.session()).toBeNull();
    expect(
      (await kid.post("/sign-in/email", { email: "comet@school.edu", password: PASSWORD })).status,
    ).toBe(401);
    expect((await kid.post("/child/sign-in", { username: "comet", password: NEXT })).status).toBe(
      200,
    );
    // The parent can end it, as for any child's account.
    expect((await parent.post("/child/parent-delete", { token: secret() })).status).toBe(200);
    expect(row()).toBeUndefined();
  });

  it("asks for the parent's email, and refuses one that can't be", async () => {
    await leave();
    expect((await ask("mum@home.test", { isParents: false })).json.message).toContain("Confirm");
    for (const email of [
      "comet@school.edu",
      "Comet+x@school.edu",
      "teacher@school.edu",
      "t@mail.school.edu",
    ])
      expect((await ask(email)).status, email).toBe(400);
    // Another child's: one that an organization manages, a teen's, and an address one of them added.
    const other = new Browser(s);
    const { id: them } = await other.signUp("nova");
    s.sqlite
      .exec(`insert into managed_account (user_id, organization_id, organization_name, origin, created_at, personal_email)
      values ('${them}', 'org', 'School', 'organization', 1, 'nova@home.test')`);
    s.sqlite.exec(`update user set age_group = null where id = '${them}'`);
    for (const email of ["nova@example.com", "nova@home.test"])
      expect((await ask(email)).json.message, email).toBe("Use a parent's or guardian's email.");
    s.sqlite.exec(`update user set age_group = 'teen' where id = '${them}'`);
    expect((await ask("nova@example.com")).status).toBe(400);
    expect(s.mail).toEqual([]);
  });

  it("isn't there before their time ends, without an age, or for a teen", async () => {
    expect((await ask()).status).toBe(403);
    await leave(0);
    expect((await ask()).status).toBe(403);
    await answerAge(s.db, id, { year: year - 15, month: 1 });
    expect((await ask()).status).toBe(403);
    expect(
      (
        await new Browser(s).post("/child/keep-account", {
          email: "a@b.test",
          password: NEXT,
          isParents: true,
        })
      ).status,
    ).toBe(401);
  });

  it("changes nothing when the parent says no, or when the account was put back meanwhile", async () => {
    await leave();
    await ask();
    await answer(false);
    expect(row().age_group).toBeNull();
    expect((await ask()).json.message).toContain("said no");
    await ask("dad@home.test");
    s.sqlite.exec("update managed_account set left_at = null, delete_at = null");
    expect((await answer()).status).toBe(404);
    expect([row().age_group, s.get("guardian"), s.get("child_request")]).toEqual([null, [], []]);
  });

  it("can be suspended by staff when the email was the child's own, and says why", async () => {
    await leave();
    await ask();
    await answer();
    expect(await childByUsername(s.db, "nobody")).toBeNull();
    expect(await childByUsername(s.db, "Comet")).toMatchObject({ id, email: "mum@home.test" });
    const staff = new Browser(s);
    await staff.signUp("staffing");
    s.sqlite.exec("update user set email_verified = 1 where email = 'staffing@example.com'");
    const suspend = (by: Browser) =>
      s.auth.api.giveBan({
        headers: new Headers({ cookie: [...by.cookies].map(([k, v]) => `${k}=${v}`).join("; ") }),
        body: { userId: id, kind: "account", reason: PARENT_EMAIL_REASON },
      });
    await expect(suspend(kid)).rejects.toThrow();
    await suspend(staff);
    expect(await activeBan((await s.auth.$context).adapter, id)).toMatchObject({
      kind: "account",
      reason: PARENT_EMAIL_REASON,
      until: null,
    });
    const told = suspendedMail("mum@home.test", "comet").text;
    for (const part of ["the child's own", "support@"]) expect(told).toContain(part);
    // They can still sign in to see it, and use nothing else.
    expect((await kid.post("/child/sign-in", { username: "comet", password: NEXT })).status).toBe(
      200,
    );
    expect((await kid.post("/update-user", { username: "comet2" })).status).toBe(403);
  });

  it("waits while accounts for children are closed", async () => {
    s.childrenOpen = false;
    await leave();
    expect((await ask()).json.message).toContain("aren't open yet");
  });
});

describe("getting back in after leaving", () => {
  it("lets someone who only had single sign-on set a password, and nobody else", async () => {
    s.sqlite.exec("delete from account");
    const forgot = (email: string) => kid.post("/password/forgot", { email });
    await forgot("comet@school.edu");
    expect(s.mail).toEqual([]);
    await endMembership(s.db, (await mustBeIn(s.db, "org", id)).org, [id]);
    s.sqlite.exec("update managed_account set personal_email = 'me@home.test'");
    for (const email of ["comet@school.edu", "me@home.test"]) {
      await forgot(email);
      expect(s.mail.at(-1)!.to).toBe(email);
      expect((await kid.post("/password/reset", { token: secret(), password: NEXT })).status).toBe(
        200,
      );
    }
    expect(
      (await kid.post("/sign-in/email", { email: "comet@school.edu", password: NEXT })).status,
    ).toBe(200);
    // Once it's personal, the address from before opens nothing.
    s.sqlite.exec(
      `update managed_account set personal_at = 1; update user set email = 'me@home.test'`,
    );
    const sent = s.mail.length;
    await forgot("comet@school.edu");
    expect(s.mail).toHaveLength(sent);
  });
});
