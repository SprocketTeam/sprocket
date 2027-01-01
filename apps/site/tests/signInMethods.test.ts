import { beforeEach, describe, expect, it } from "vite-plus/test";
import { confirmWays, passkeySite } from "../src/lib/server/signInMethods.ts";
import { Browser, codeFor, PASSWORD, Site } from "./account.ts";

let site: Site;
let ana: Browser;
beforeEach(async () => {
  site = new Site();
  ana = new Browser(site);
  await ana.signUp("ana");
});

async function turnOnTwoFactor(browser: Browser) {
  const { json } = await browser.post("/two-factor/enable", { password: PASSWORD });
  const { totpURI, backupCodes } = json as { totpURI: string; backupCodes: string[] };
  expect((await browser.post("/two-factor/verify-totp", { code: codeFor(totpURI) })).status).toBe(
    200,
  );
  return { totpURI, backupCodes };
}

const addPasskey = (userId: string, id = "pk1") =>
  site.sqlite
    .prepare(
      "insert into passkey (id, public_key, user_id, credential_id, counter, device_type, backed_up) values (?, 'k', ?, ?, 0, 'multiDevice', 1)",
    )
    .run(id, userId, `credential-${id}`);

const accountId = (userId: string, provider = "credential") =>
  site.get("account", `user_id = '${userId}' and provider_id = '${provider}'`)[0]!.id as string;

/** An account made with GitHub, signed in. */
async function madeWithGitHub() {
  const browser = new Browser(site);
  const { id } = await browser.signUp("git");
  site.sqlite
    .prepare(
      "update account set provider_id = 'github', account_id = '7', password = null where user_id = ?",
    )
    .run(id);
  return { browser, id };
}

describe("two-factor authentication", () => {
  it("asks for a code after the password, and gives no session before it", async () => {
    const { totpURI } = await turnOnTwoFactor(ana);
    const other = new Browser(site);
    const reply = await other.signIn("ana");
    expect(reply.json.twoFactorRedirect).toBe(true);
    expect(await other.session()).toBeNull();
    expect((await other.post("/two-factor/verify-totp", { code: "000000" })).status).toBe(401);
    expect(await other.session()).toBeNull();
    await other.post("/two-factor/verify-totp", { code: codeFor(totpURI) });
    expect(await other.session()).not.toBeNull();
    // Not a trusted device, so the next time asks again.
    await other.post("/sign-out");
    expect((await other.signIn("ana")).json.twoFactorRedirect).toBe(true);
  });

  it("doesn't ask on a trusted device", async () => {
    const { totpURI } = await turnOnTwoFactor(ana);
    const other = new Browser(site);
    await other.signIn("ana");
    await other.post("/two-factor/verify-totp", { code: codeFor(totpURI), trustDevice: true });
    await other.post("/sign-out");
    expect((await other.signIn("ana")).json.twoFactorRedirect).toBeUndefined();
    expect(await other.session()).not.toBeNull();
  });

  it("takes each backup code once", async () => {
    const { backupCodes } = await turnOnTwoFactor(ana);
    const use = async () => {
      const other = new Browser(site);
      await other.signIn("ana");
      await other.post("/two-factor/verify-backup-code", { code: backupCodes[0] });
      return other.session();
    };
    expect(await use()).not.toBeNull();
    expect(await use()).toBeNull();
  });

  it("stops after too many wrong codes", async () => {
    const { totpURI } = await turnOnTwoFactor(ana);
    for (let round = 0; round < 2; round++) {
      const guesser = new Browser(site);
      await guesser.signIn("ana");
      for (let i = 0; i < 5; i++)
        await guesser.post("/two-factor/verify-totp", { code: `00000${i}` });
    }
    const other = new Browser(site);
    await other.signIn("ana");
    await other.post("/two-factor/verify-totp", { code: codeFor(totpURI) });
    expect(await other.session()).toBeNull();
  });

  it("needs the password to turn off or to make new backup codes", async () => {
    await turnOnTwoFactor(ana);
    for (const path of ["/two-factor/disable", "/two-factor/generate-backup-codes"]) {
      expect((await ana.post(path, { password: "wrong-password" })).status).toBe(400);
      expect((await ana.post(path, {})).status).toBe(400);
    }
    expect((await ana.post("/two-factor/disable", { password: PASSWORD })).status).toBe(200);
    expect((await new Browser(site).signIn("ana")).json.twoFactorRedirect).toBeUndefined();
  });

  it("keeps the password while it's on", async () => {
    const { user } = (await ana.session())!;
    addPasskey(user.id);
    await turnOnTwoFactor(ana);
    const removed = await ana.post("/unlink-account", { accountId: accountId(user.id) });
    expect(removed.status).toBe(400);
    expect(removed.json.message).toMatch(/two-factor/);
  });

  it("goes away with the account", async () => {
    await turnOnTwoFactor(ana);
    site.sqlite.exec("delete from user");
    expect(site.get("two_factor")).toEqual([]);
  });
});

describe("a password", () => {
  it("can be added to an account made with GitHub, and then two-factor too", async () => {
    const { browser, id } = await madeWithGitHub();
    expect((await browser.post("/two-factor/enable", { password: PASSWORD })).status).toBe(400);
    expect((await browser.post("/password/add", { newPassword: "short" })).status).toBe(400);
    expect((await browser.post("/password/add", { newPassword: PASSWORD })).status).toBe(200);
    expect((await browser.post("/password/add", { newPassword: "another-one" })).status).toBe(400);
    await turnOnTwoFactor(browser);
    expect((await new Browser(site).signIn("git")).json.twoFactorRedirect).toBe(true);
    expect(site.get("account", `user_id = '${id}'`)).toHaveLength(2);
  });

  it("needs a recent sign-in to be added", async () => {
    const { browser } = await madeWithGitHub();
    site.sqlite.exec(`update session set created_at = created_at - ${2 * 24 * 60 * 60 * 1000}`);
    expect((await browser.post("/password/add", { newPassword: PASSWORD })).status).toBe(403);
    expect((await new Browser(site).post("/password/add", { newPassword: PASSWORD })).status).toBe(
      401,
    );
  });
});

describe("the last way to sign in", () => {
  it("can't be removed", async () => {
    const { user } = (await ana.session())!;
    const remove = () => ana.post("/unlink-account", { accountId: accountId(user.id) });
    expect((await remove()).status).toBe(400);
    addPasskey(user.id);
    expect((await remove()).status).toBe(200);
    const last = await ana.post("/passkey/delete-passkey", { id: "pk1" });
    expect(last.status).toBe(400);
    expect(last.json.message).toMatch(/only way/);
    addPasskey(user.id, "pk2");
    expect((await ana.post("/passkey/delete-passkey", { id: "pk1" })).status).toBe(200);
  });

  it("doesn't count a provider that's turned off", async () => {
    const { browser, id } = await madeWithGitHub();
    addPasskey(id);
    site.providers = [];
    expect((await browser.post("/passkey/delete-passkey", { id: "pk1" })).status).toBe(400);
    site.providers = ["github"];
    expect((await browser.post("/passkey/delete-passkey", { id: "pk1" })).status).toBe(200);
  });

  it("leaves other people's passkeys alone", async () => {
    addPasskey((await ana.session())!.user.id);
    const ben = new Browser(site);
    await ben.signUp("ben");
    expect((await ben.post("/passkey/delete-passkey", { id: "pk1" })).status).not.toBe(200);
    expect(site.get("passkey")).toHaveLength(1);
  });
});

describe("passkeys", () => {
  it("can't make an account", async () => {
    const stranger = new Browser(site);
    const options = await stranger.fetch(
      "/passkey/generate-register-options?name=new@example.com&context=x",
    );
    expect(options.status).toBe(401);
    expect(
      (await stranger.post("/passkey/verify-registration", { response: {}, name: "x" })).status,
    ).toBe(401);
  });

  it("are saved under the email, whatever name someone gives one", async () => {
    const asked = await ana.fetch("/passkey/generate-register-options?name=Work%20laptop");
    expect(asked.status).toBe(200);
    const { id } = (await ana.session())!.user;
    const [{ email }] = site.get("user", `id = '${id}'`) as [{ email: string }];
    expect(email).toContain("@");
    expect(asked.json).toMatchObject({ user: { name: email, id: expect.any(String) } });
  });

  it("have to check who is using the device", async () => {
    const asked = await new Browser(site).fetch("/passkey/generate-authenticate-options");
    expect(asked.json).toMatchObject({ rpId: "localhost", userVerification: "required" });
    const made = await ana.fetch("/passkey/generate-register-options");
    expect(made.json.authenticatorSelection.userVerification).toBe("required");
  });

  it("work on the site and the studio, wherever they are", () => {
    expect(
      passkeySite("https://sprocket.example", "sprocket.example", [
        "https://sprocket.example",
        "https://studio.sprocket.example",
      ]),
    ).toEqual({
      rpID: "sprocket.example",
      origin: ["https://sprocket.example", "https://studio.sprocket.example"],
    });
    expect(
      passkeySite("https://accounts.fork.dev", undefined, ["https://studio.other.dev"]),
    ).toEqual({ rpID: "accounts.fork.dev", origin: ["https://accounts.fork.dev"] });
  });
});

it("keeps the last way in for a token too", async () => {
  const reply = await new Browser(site).signIn("ana");
  const { id } = reply.json.user as { id: string };
  const remove = () =>
    new Browser(site).fetch("/unlink-account", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${reply.headers.get("set-auth-token")}`,
      },
      body: JSON.stringify({ providerId: "credential", accountId: accountId(id) }),
    });
  const refused = await remove();
  expect(refused.status).toBe(400);
  expect(refused.json.message).toContain("only way to sign in");
  addPasskey(id);
  expect((await remove()).status).toBe(200);
});

describe("connecting Google or GitHub", () => {
  const connect = () =>
    ana.post("/link-social", { provider: "github", callbackURL: "/dashboard/account" });

  it("needs a sign-in from the last day, because it's a new way in", async () => {
    // GitHub isn't set up in these tests, so getting that far is enough.
    expect((await connect()).json.code).toBe("PROVIDER_NOT_FOUND");
    site.sqlite.exec(`update session set created_at = ${Date.now() - 2 * 24 * 60 * 60 * 1000}`);
    const old = await connect();
    expect([old.status, old.json.code]).toEqual([403, "SESSION_NOT_FRESH"]);
  });
});

describe("confirming that it's them", () => {
  const google = { providerId: "google" };
  const password = { providerId: "credential", password: "hash" };
  const ways = (accounts: Parameters<typeof confirmWays>[0], passkeys = 0) =>
    confirmWays(accounts, passkeys, ["google", "github"]);

  it("offers only what the account has", () => {
    expect(ways([google])).toEqual({
      password: false,
      passkeys: false,
      providers: ["google"],
      organization: false,
    });
    expect(ways([password], 2)).toMatchObject({ password: true, passkeys: true, providers: [] });
    expect(ways([{ providerId: "org-school" }]).organization).toBe(true);
  });

  it("leaves out a removed password and a provider that isn't set up", () => {
    expect(ways([{ providerId: "credential", password: null }]).password).toBe(false);
    expect(confirmWays([google], 0, ["github"]).providers).toEqual([]);
  });
});
