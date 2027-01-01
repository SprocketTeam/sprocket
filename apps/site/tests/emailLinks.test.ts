import { beforeEach, describe, expect, it } from "vite-plus/test";
import { Browser, PASSWORD, Site } from "./account.ts";

const NEW = "a-new-password-1";
let site: Site;
let ada: Browser;
let inbox: Browser;

const tokenIn = (at = -1) => /\/(?:reset|verify)#([\w-]{43})/.exec(site.mail.at(at)!.text)![1]!;
const forgot = (email = "ada@example.com") => inbox.post("/password/forgot", { email });
const reset = (token = tokenIn(), password = NEW) =>
  inbox.post("/password/reset", { token, password });
const verified = () => site.get("user", "handle = 'ada'")[0]!.email_verified;

beforeEach(async () => {
  site = new Site();
  ada = new Browser(site);
  inbox = new Browser(site);
  await ada.signUp("ada");
});

describe("resetting a password", () => {
  it("sets a new one, signs out everywhere, and signs nobody in", async () => {
    expect((await forgot("ADA@example.com ")).status).toBe(200);
    expect(site.mail[0]).toMatchObject({ to: "ada@example.com", kind: "password" });
    expect(JSON.stringify(site.get("verification"))).not.toContain(tokenIn());
    expect((await reset()).status).toBe(200);
    expect(await ada.session()).toBeNull();
    expect(await inbox.session()).toBeNull();
    expect((await ada.signIn("ada", PASSWORD)).status).toBe(401);
    expect((await ada.signIn("ada", NEW)).status).toBe(200);
    expect(verified()).toBe(1);
  });

  it("works once, and ends the other links", async () => {
    await forgot();
    await forgot();
    const [first, second] = [tokenIn(0), tokenIn(1)];
    expect((await reset(first)).status).toBe(200);
    expect((await reset(first, "another-one-22")).status).toBe(400);
    expect((await reset(second, "another-one-22")).status).toBe(400);
  });

  it("keeps the link when the password is too short, and runs out after an hour", async () => {
    await forgot();
    expect((await reset(tokenIn(), "short")).status).toBe(400);
    site.sqlite.exec("update verification set expires_at = 1");
    expect((await reset()).status).toBe(400);
    expect((await ada.signIn("ada")).status).toBe(200);
  });

  it("answers the same for nobody and for an account without a password", async () => {
    expect((await forgot("nobody@example.com")).json).toEqual({ ok: true });
    site.sqlite.exec("update account set password = null");
    expect((await forgot()).json).toEqual({ ok: true });
    expect(site.mail).toHaveLength(0);
  });

  it("sends five links a day at most", async () => {
    for (let i = 0; i < 7; i++) expect((await forgot()).status).toBe(200);
    expect(site.mail).toHaveLength(5);
  });

  it("takes away what someone else added to an account with this email", async () => {
    const { id } = site.get("user")[0] as { id: string };
    site.sqlite.exec(
      `insert into account (id, account_id, provider_id, user_id, created_at, updated_at) values ('x', '7', 'github', '${id}', 1, 1);
       update user set two_factor_enabled = 1;`,
    );
    await forgot();
    await reset();
    expect(site.get("account").map((row) => row.provider_id)).toEqual(["credential"]);
    expect((await inbox.signIn("ada", NEW)).json.twoFactorRedirect).toBeUndefined();
  });

  it("keeps two-factor authentication and the other ways in when the email was verified", async () => {
    const { id } = site.get("user")[0] as { id: string };
    site.sqlite.exec(
      `insert into account (id, account_id, provider_id, user_id, created_at, updated_at) values ('x', '7', 'github', '${id}', 1, 1);
       update user set two_factor_enabled = 1, email_verified = 1;`,
    );
    await forgot();
    await reset();
    expect(site.get("account")).toHaveLength(2);
    expect(site.get("user")[0]!.two_factor_enabled).toBe(1);
  });
});

describe("verifying an email", () => {
  it("needs the link's button, and works from any browser", async () => {
    expect((await inbox.post("/email/send-link")).status).toBe(401);
    expect((await ada.post("/email/send-link")).status).toBe(200);
    expect(site.mail[0]).toMatchObject({ to: "ada@example.com", kind: "verify" });
    expect(verified()).toBe(0);
    expect((await inbox.fetch(`/email/verify?token=${tokenIn()}`)).status).toBe(404);
    expect(verified()).toBe(0);
    expect((await inbox.post("/email/verify", { token: tokenIn() })).status).toBe(200);
    expect(verified()).toBe(1);
    expect(await inbox.session()).toBeNull();
    expect((await ada.post("/email/send-link")).status).toBe(400);
  });

  it("isn't for an address the account no longer has, or a reset link", async () => {
    await ada.post("/email/send-link");
    site.sqlite.exec("update user set email = 'new@example.com'");
    expect((await inbox.post("/email/verify", { token: tokenIn() })).status).toBe(400);
    await forgot("new@example.com");
    expect((await inbox.post("/email/verify", { token: tokenIn() })).status).toBe(400);
    expect(verified()).toBe(0);
  });

  it("says so when the email can't be sent, and leaves no link behind", async () => {
    site.mailFails = true;
    expect((await ada.post("/email/send-link")).status).toBe(400);
    expect(site.get("verification", "identifier like 'email-verify:%'")).toEqual([]);
  });
});

it("signing in again replaces the old session only for the same account", async () => {
  await ada.signIn("ada");
  expect(site.get("session")).toHaveLength(1);
  await new Browser(site).signUp("bob");
  await ada.signIn("bob");
  expect(site.get("session")).toHaveLength(3);
});
