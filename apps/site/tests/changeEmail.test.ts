import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { staffAccess } from "../src/lib/server/staffAccess.ts";
import { Browser, PASSWORD, Site } from "./account.ts";

const NEW = "new@example.com";
let site: Site;
let ada: Browser;
let adaId: string;

const tokenIn = (at = -1) => /\/new-email#([\w-]{43})/.exec(site.mail.at(at)!.text)![1]!;
const ask = (email = NEW, by = ada) => by.post("/email/change", { email });
const confirm = (token = tokenIn(), by = ada) => by.post("/email/change/confirm", { token });
const person = () => site.get("user", `id = '${adaId}'`)[0]!;
const links = () => site.get("verification", "identifier like 'email-change:%'");
const unchanged = () => expect(person().email).toBe("ada@example.com");
const managed = (origin: string, more = "") =>
  site.sqlite.exec(
    `insert into organization (id, name, slug, status, created_at) values ('school', 'Oak School', 'school', 'approved', 1);
     insert into managed_account (user_id, organization_id, organization_name, origin, created_at) values ('${adaId}', 'school', 'Oak School', '${origin}', 1);
     ${more}`,
  );
const ban = (kind: string, until: number | null = null) =>
  site.sqlite
    .prepare(
      "insert into ban (id, user_id, username, kind, reason, created_at, until) values ('b', ?, 'ada', ?, 'x', 1, ?)",
    )
    .run(adaId, kind, until);

beforeEach(async () => {
  site = new Site();
  ada = new Browser(site);
  adaId = (await ada.signUp("ada")).id;
  site.sqlite.exec("update user set email_verified = 1");
});

describe("changing an email", () => {
  it("waits for the new address, then tells the old one", async () => {
    expect((await ask(" NEW@Example.com ")).json).toEqual({ ok: true });
    expect(site.mail).toHaveLength(1);
    expect(site.mail[0]).toMatchObject({ to: NEW, kind: "verify" });
    expect(JSON.stringify(site.get("verification"))).not.toContain(tokenIn());
    unchanged();

    expect((await confirm()).status).toBe(200);
    expect(person()).toMatchObject({ email: NEW, email_verified: 1 });
    expect(site.mail[1]).toMatchObject({ to: "ada@example.com", kind: "notice" });
    expect(site.mail[1]!.text).not.toContain(NEW);
    expect((await ada.signIn("ada")).status).toBe(401);
    expect((await ada.signIn("new", PASSWORD)).status).toBe(200);
  });

  it("verifies an account that wasn't, and never before the link", async () => {
    site.sqlite.exec("update user set email_verified = 0");
    await ask();
    expect(person()).toMatchObject({ email: "ada@example.com", email_verified: 0 });
    await confirm();
    expect(person()).toMatchObject({ email: NEW, email_verified: 1 });
  });

  it("needs a session from the last day to ask", async () => {
    expect((await ask(NEW, new Browser(site))).status).toBe(401);
    site.sqlite.exec(`update session set created_at = ${Date.now() - 25 * 60 * 60 * 1000}`);
    const reply = await ask();
    expect(reply.status).toBe(403);
    expect(reply.json.code).toBe("SESSION_NOT_FRESH");
    expect(site.mail).toHaveLength(0);
  });

  it("works only in the account that asked, and leaves the link for it", async () => {
    await ask();
    const ben = new Browser(site);
    await ben.signUp("ben");
    expect((await confirm(tokenIn(), new Browser(site))).status).toBe(401);
    expect((await confirm(tokenIn(), ben)).status).toBe(400);
    expect(site.get("user", "handle = 'ben'")[0]!.email).toBe("ben@example.com");
    unchanged();
    expect((await confirm()).status).toBe(200);
  });

  it("works once, for a day, and only the newest link", async () => {
    await ask();
    const first = tokenIn();
    await ask("other@example.com");
    expect((await confirm(first)).status).toBe(400);
    const token = tokenIn();
    site.sqlite.exec("update verification set expires_at = 1");
    expect((await confirm(token)).status).toBe(400);
    unchanged();

    await ask();
    const used = tokenIn();
    expect((await confirm(used)).status).toBe(200);
    expect((await confirm(used)).status).toBe(400);
    expect(links()).toEqual([]);
  });

  it("doesn't take a link from a GET, a verification, or after the email changed some other way", async () => {
    await ask();
    expect((await ada.fetch(`/email/change/confirm?token=${tokenIn()}`)).status).toBe(404);
    expect((await ada.post("/email/verify", { token: tokenIn() })).status).toBe(400);
    site.sqlite.exec("update user set email = 'third@example.com'");
    expect((await confirm()).status).toBe(400);
    expect(person().email).toBe("third@example.com");
  });

  it("answers the same for a taken address, and only its inbox hears why", async () => {
    await new Browser(site).signUp("ben");
    const taken = await ask("ben@example.com");
    expect(taken).toMatchObject({ status: 200, json: (await ask()).json });
    expect(site.mail[0]).toMatchObject({ to: "ben@example.com" });
    expect(site.mail[0]!.text).not.toContain("new-email");
    site.mailFails = true;
    const failed = [await ask("ben@example.com"), await ask()].map(({ status, json }) => ({
      status,
      json,
    }));
    expect(failed[0]).toEqual(failed[1]);
    expect(failed[0]!.status).toBe(400);
    expect(links()).toEqual([]);
  });

  it("refuses an address that someone took before the link was opened", async () => {
    await ask();
    await new Browser(site).signUp("new");
    expect((await confirm()).status).toBe(400);
    unchanged();
  });

  it("refuses the same address, and what isn't one", async () => {
    for (const bad of ["ada@example.com", "ADA@example.com", "ada", "x@child.invalid", ""])
      expect((await ask(bad)).status).toBe(400);
    expect(site.mail).toHaveLength(0);
  });

  it("sends five a day at most, from an account and to an address", async () => {
    for (let i = 0; i < 5; i++) expect((await ask(`a${i}@example.com`)).status).toBe(200);
    expect((await ask()).status).toBe(400);
    expect(site.mail).toHaveLength(5);
    site.sqlite.exec("delete from verification");
    for (let i = 0; i < 5; i++) await ask();
    const ben = new Browser(site);
    await ben.signUp("ben");
    site.mail.length = 0;
    expect((await ask(NEW, ben)).status).toBe(400);
    expect(site.mail).toHaveLength(0);
  });

  it("still changes when the old address can't be told", async () => {
    await ask();
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    site.mailFails = true;
    expect((await confirm()).status).toBe(200);
    expect(person().email).toBe(NEW);
  });
});

describe("who can't change it", () => {
  it("a child", async () => {
    await ask();
    site.sqlite.exec("update user set age_group = 'child'");
    expect((await confirm()).status).toBe(403);
    expect((await ask()).status).toBe(403);
    unchanged();
  });

  it("an account that an organization made, until it's personal", async () => {
    await ask();
    managed("organization");
    expect((await confirm()).status).toBe(403);
    const reply = await ask();
    expect(reply.status).toBe(403);
    expect(reply.json.message).toContain("Oak School");
    site.sqlite.exec("update managed_account set left_at = 1");
    expect((await ask()).status).toBe(403);
    unchanged();
    site.sqlite.exec("update managed_account set personal_at = 1");
    expect((await ask()).status).toBe(200);
  });

  it("but someone who joined an organization with their own account can", async () => {
    managed("personal");
    await ask();
    expect((await confirm()).status).toBe(200);
  });

  it("someone banned, also for a week", async () => {
    await ask();
    ban("sharing", Date.now() + 60_000);
    expect((await confirm()).status).toBe(403);
    expect((await ask()).status).toBe(403);
    site.sqlite.exec("update ban set kind = 'account', until = null");
    expect((await ask()).status).toBe(403);
    unchanged();
    site.sqlite.exec("update ban set lifted_at = 1");
    expect((await ask()).status).toBe(200);
  });

  it("anyone, to a staff address, so nobody becomes staff with it", async () => {
    expect((await ask("staff@example.com")).status).toBe(403);
    expect(site.mail).toHaveLength(0);
    await ask();
    const access = async () => {
      const { id, email, email_verified } = person() as Record<string, string>;
      return staffAccess(site.db, { id: id!, email: email!, emailVerified: !!email_verified }, [
        NEW,
      ]);
    };
    expect(await access()).toBeNull();
  });
});

it("a parent keeps the children they manage, and nobody else's move", async () => {
  site.sqlite.exec(
    `update user set age_group = 'adult';
     insert into user (id, name, email, handle, age_group, created_at, updated_at) values
       ('kid', '', 'k@child.invalid', 'kid', 'child', 1, 1), ('other', '', 'o@child.invalid', 'other', 'child', 1, 1);
     insert into guardian (id, user_id, email, token_hash, notice_version, agreed_at) values
       ('g1', 'kid', 'ada@example.com', 'h1', 'v', 1), ('g2', 'other', 'eve@example.com', 'h2', 'v', 1);`,
  );
  await ask();
  await confirm();
  expect(site.get("guardian").map((row) => row.email)).toEqual([NEW, "eve@example.com"]);
});
